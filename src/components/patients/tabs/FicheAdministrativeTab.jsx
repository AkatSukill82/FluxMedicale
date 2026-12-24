import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  User,
  MapPin,
  Phone,
  CreditCard,
  Save,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Shield,
  HeartHandshake
} from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import { nissValidator } from '../../eid/nissValidator';
import { toast } from 'sonner';
import { useI18n } from '../../i18n/i18nContext';

import IdSupportButton from '../../idsupport/IdSupportButton';
import PrescriptionReminders from '../../prescriptions/PrescriptionReminders';
import PatientCommunicationPanel from '../../communication/PatientCommunicationPanel';
import GDPRConsentManager from '../../gdpr/GDPRConsentManager';
import { recordAudit } from '@/lib/auditLog';
import { findPatientsByNiss } from '@/lib/patientLookup';
import { plainError } from '@/lib/plainError';
import { usePermissions, PERMISSIONS } from '../../auth/RBACGuard';
import PatientSharing from '../PatientSharing';

const SSIN_SYSTEM = 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin';

// Entrées du dossier affichées et modifiées par ce formulaire
const getOfficialName = (patient) => patient.name?.find(n => n.use === 'official') || patient.name?.[0];
const getTelecom = (patient, system) => patient.telecom?.find(c => c.system === system);
const getNiss = (patient) => patient.identifier?.find(id => id.system === SSIN_SYSTEM)?.value || '';

const buildFormData = (patient) => {
  const name = getOfficialName(patient);
  const address = patient.address?.[0];
  return {
    given: name?.given?.[0] || '',
    family: name?.family || '',
    birthDate: patient.birthDate || '',
    gender: patient.gender || 'unknown',
    niss: getNiss(patient),
    address_line: address?.line?.[0] || '',
    city: address?.city || '',
    postalCode: address?.postalCode || '',
    phone: getTelecom(patient, 'phone')?.value || '',
    email: getTelecom(patient, 'email')?.value || '',
    mutuelle: patient.mutuelle || '',
    numero_mutuelle: patient.numero_mutuelle || '',
    attending_physician: patient.attending_physician || '',
    trusted_name: patient.trusted_person?.name || '',
    trusted_phone: patient.trusted_person?.phone || '',
    trusted_relation: patient.trusted_person?.relation || '',
    care_wishes: patient.care_wishes || '',
    allergies: patient.allergies || ''
  };
};

const buildNissValidation = (niss) => ({
  isValid: niss ? nissValidator.validate(niss).isValid : null,
  error: null
});

export default function FicheAdministrativeTab({ patient }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);

  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });

  const { hasPermission } = usePermissions(currentUser);
  const canEdit = hasPermission(PERMISSIONS.EDIT_PATIENTS);
  const canEditMedical = hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA);
  const canSeeMedical = hasPermission(PERMISSIONS.VIEW_MEDICAL_DATA);
  const [isSaving, setIsSaving] = useState(false);

  const [formData, setFormData] = useState(() => buildFormData(patient));
  const [nissValidation, setNissValidation] = useState(() => buildNissValidation(getNiss(patient)));

  // Hors édition (chargement, annulation, dossier rafraîchi) : refléter le dossier
  useEffect(() => {
    if (isEditing) return;
    setFormData(buildFormData(patient));
    setNissValidation(buildNissValidation(getNiss(patient)));
  }, [patient, isEditing]);

  const updatePatientMutation = useMutation({
    mutationFn: (data) => base44.entities.Patient.update(patient.id, data),
    onSuccess: async () => {
      // Attendre le dossier à jour avant de quitter l'édition
      await queryClient.invalidateQueries({ queryKey: ['patient', patient.id] });
      queryClient.invalidateQueries({ queryKey: ['allPatients'] });
      toast.success(t('admin.updateSuccess'));
      setIsEditing(false);
    },
    onError: () => {
      toast.error(t('errors.savingData'));
    }
  });

  const handleNissChange = (value) => {
    setFormData({ ...formData, niss: value });

    // Validation en temps réel
    if (value.length === 0) {
      setNissValidation({ isValid: null, error: null });
      return;
    }

    const normalized = nissValidator.normalize(value);

    if (normalized.length < 11) {
      setNissValidation({ isValid: false, error: t('admin.nissIncomplete') });
      return;
    }

    const validation = nissValidator.validate(normalized);
    setNissValidation({
      isValid: validation.isValid,
      error: validation.error
    });
  };

  const handleVerifyNiss = () => {
    const validation = nissValidator.validate(formData.niss);
    setNissValidation(validation);

    if (validation.isValid) {
      toast.success(t('admin.nissValid'));
    } else {
      toast.error(validation.error || t('admin.nissInvalid'));
    }
  };

  const handleSave = async () => {
    if (isSaving) return;
    if (!formData.family.trim()) {
      toast.error('Le nom du patient est obligatoire');
      return;
    }
    if (!formData.birthDate || formData.birthDate > format(new Date(), 'yyyy-MM-dd')) {
      toast.error('Veuillez indiquer une date de naissance valide');
      return;
    }
    // Vérifier le NISS s'il a été modifié : un ancien NISS erroné ne doit pas
    // empêcher de corriger l'adresse ou le téléphone.
    if (formData.niss && formData.niss !== getNiss(patient)) {
      const validation = nissValidator.validate(formData.niss);
      if (!validation.isValid) {
        toast.error(validation.error || t('admin.nissInvalid'));
        return;
      }
    }

    setIsSaving(true);
    try {
      const normalizedNiss = nissValidator.normalize(formData.niss);

      // Vérifier les doublons côté serveur, si le NISS a changé
      if (normalizedNiss && normalizedNiss !== nissValidator.normalize(getNiss(patient))) {
        let lookup;
        try {
          lookup = await findPatientsByNiss(normalizedNiss);
        } catch (lookupError) {
          toast.error("Le nouveau NISS n'a pas pu être vérifié", { description: plainError(lookupError) });
          return;
        }
        const duplicates = lookup.matches.filter(p => p.id !== patient.id);

        if (duplicates.length > 0) {
          toast.error(t('admin.nissDuplicate', { count: duplicates.length }));
          return;
        }
        if (lookup.truncated) {
          toast.error('Recherche de doublon incomplète : le nouveau NISS n\'a pas été enregistré.');
          return;
        }
      }

      // Ne remplacer que l'entrée éditée : les autres noms, numéros,
      // identifiants et adresses du dossier sont conservés.
      const currentName = getOfficialName(patient);
      const given = [formData.given.trim(), ...(currentName?.given || []).slice(1)].filter(Boolean);
      const newName = { ...currentName, use: 'official', family: formData.family.trim(), given };

      const mergeTelecom = (list, system, use, value) => {
        const current = getTelecom(patient, system);
        const others = list.filter(c => c !== current);
        return value.trim() ? [{ use, ...current, system, value: value.trim() }, ...others] : others;
      };
      let telecom = patient.telecom || [];
      telecom = mergeTelecom(telecom, 'email', 'home', formData.email);
      telecom = mergeTelecom(telecom, 'phone', 'mobile', formData.phone);

      const [currentAddress, ...otherAddresses] = patient.address || [];
      const hasAddress = [formData.address_line, formData.city, formData.postalCode].some(v => v.trim());
      const newAddress = {
        country: 'BE',
        ...currentAddress,
        line: [formData.address_line.trim(), ...(currentAddress?.line || []).slice(1)].filter(Boolean),
        city: formData.city.trim(),
        postalCode: formData.postalCode.trim()
      };

      const updatedPatient = {
        name: patient.name?.length
          ? patient.name.map(n => (n === currentName ? newName : n))
          : [newName],
        birthDate: formData.birthDate,
        gender: formData.gender,
        identifier: [
          ...(normalizedNiss ? [{ system: SSIN_SYSTEM, value: normalizedNiss }] : []),
          ...(patient.identifier || []).filter(id => id.system !== SSIN_SYSTEM)
        ],
        address: hasAddress ? [newAddress, ...otherAddresses] : otherAddresses,
        telecom,
        mutuelle: formData.mutuelle,
        numero_mutuelle: formData.numero_mutuelle,
        attending_physician: formData.attending_physician.trim(),
        trusted_person: {
          name: formData.trusted_name.trim(),
          phone: formData.trusted_phone.trim(),
          relation: formData.trusted_relation.trim()
        },
        ...(canEditMedical && {
          care_wishes: formData.care_wishes.trim(),
          allergies: formData.allergies.trim()
        })
      };

      try {
        await updatePatientMutation.mutateAsync(updatedPatient);
      } catch {
        return; // message affiché par onError, saisie conservée
      }

      // Audit log
      if (currentUser) {
        await recordAudit({
          user_email: currentUser.email,
          action: 'UPDATE_PATIENT_ADMIN',
          target_entity: 'Patient',
          target_id: patient.id,
          patient_id: patient.id,
          access_action: 'UPDATE',
          details: 'Mise à jour de la fiche administrative',
          timestamp: new Date().toISOString()
        }).catch(console.error);
      }
    } catch (error) {
      console.error('Save error:', error);
      toast.error(t('errors.savingData'));
    } finally {
      setIsSaving(false);
    }
  };

  const getNissBadge = () => {
    if (nissValidation.isValid === null) return null;

    if (nissValidation.isValid) {
      return (
        <Badge className="bg-green-100 text-green-800 flex items-center gap-1">
          <CheckCircle className="w-3 h-3" />
          {t('admin.nissValid')}
        </Badge>
      );
    } else {
      return (
        <Badge className="bg-red-100 text-red-800 flex items-center gap-1">
          <XCircle className="w-3 h-3" />
          {t('admin.nissInvalid')}
        </Badge>
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h3 className="text-lg font-semibold text-slate-900">{t('admin.title')}</h3>
        {!isEditing ? (
          canEdit && (
            <Button onClick={() => setIsEditing(true)}>
              {t('common.modify')}
            </Button>
          )
        ) : (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setIsEditing(false)} disabled={isSaving}>
              {t('actions.cancel')}
            </Button>
            <Button onClick={handleSave} disabled={isSaving}>
              <Save className="w-4 h-4 mr-2" />
              {isSaving ? t('admin.saving') : t('admin.save')}
            </Button>
          </div>
        )}
      </div>

      <PatientSharing patient={patient} />

      {/* Identité */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User className="w-5 h-5 text-blue-600" />
            {t('admin.identity')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="given">{t('admin.firstName')}</Label>
              <Input
                id="given"
                value={formData.given}
                onChange={(e) => setFormData({ ...formData, given: e.target.value })}
                disabled={!isEditing}
              />
            </div>
            <div>
              <Label htmlFor="family">{t('admin.lastName')}</Label>
              <Input
                id="family"
                value={formData.family}
                onChange={(e) => setFormData({ ...formData, family: e.target.value })}
                disabled={!isEditing}
              />
            </div>
            <div>
              <Label htmlFor="birthDate">{t('admin.birthDate')}</Label>
              <Input
                id="birthDate"
                type="date"
                value={formData.birthDate}
                onChange={(e) => setFormData({ ...formData, birthDate: e.target.value })}
                disabled={!isEditing}
              />
            </div>
            <div>
              <Label htmlFor="gender">{t('admin.gender')}</Label>
              <select
                id="gender"
                value={formData.gender}
                onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                disabled={!isEditing}
                className="w-full p-2 border rounded-md"
              >
                <option value="male">{t('admin.male')}</option>
                <option value="female">{t('admin.female')}</option>
                <option value="other">{t('admin.other')}</option>
                <option value="unknown">{t('admin.unknown')}</option>
              </select>
            </div>
          </div>

          {/* NISS + IdSupport */}
          <div className="pt-4 border-t">
            <div className="space-y-4"> {/* Changed to space-y-4 to match new structure */}
              {/* NISS - Section dédiée */}
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <Label htmlFor="niss" className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-blue-600" />
                    {t('admin.nissLabel')}
                  </Label>
                  {getNissBadge()}
                </div>

                <div className="flex gap-2">
                  <Input
                    id="niss"
                    value={formData.niss}
                    onChange={(e) => handleNissChange(e.target.value)}
                    disabled={!isEditing}
                    placeholder={t('admin.nissPlaceholder')}
                    className="font-mono"
                    maxLength={15}
                  />
                  {isEditing && formData.niss && (
                    <Button
                      onClick={handleVerifyNiss}
                      variant="outline"
                      className="whitespace-nowrap"
                    >
                      <CheckCircle className="w-4 h-4 mr-2" />
                      {t('admin.verify')}
                    </Button>
                  )}
                </div>

                {nissValidation.error && (
                  <Alert className="bg-red-50 border-red-200">
                    <AlertTriangle className="w-4 h-4 text-red-600" />
                    <AlertDescription className="text-red-900">
                      {nissValidation.error}
                    </AlertDescription>
                  </Alert>
                )}

                {formData.niss && nissValidation.isValid && (
                  <p className="text-sm text-slate-600">
                    {t('admin.normalizedFormat')}: <code className="bg-slate-100 px-2 py-1 rounded font-mono text-xs">
                      {nissValidator.format(formData.niss)}
                    </code>
                  </p>
                )}

                <p className="text-xs text-slate-500">
                  {t('admin.nissValidationRules')}
                </p>
              </div>

              {/* Bouton IdSupport */}
              {!isEditing && getNiss(patient) && (
                <IdSupportButton patient={patient} />
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Adresse */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MapPin className="w-5 h-5 text-blue-600" />
            {t('admin.addressFhir')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label htmlFor="address_line">{t('admin.streetNumber')}</Label>
            <Input
              id="address_line"
              value={formData.address_line}
              onChange={(e) => setFormData({ ...formData, address_line: e.target.value })}
              disabled={!isEditing}
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="postalCode">{t('admin.postalCode')}</Label>
              <Input
                id="postalCode"
                value={formData.postalCode}
                onChange={(e) => setFormData({ ...formData, postalCode: e.target.value })}
                disabled={!isEditing}
              />
            </div>
            <div>
              <Label htmlFor="city">{t('admin.city')}</Label>
              <Input
                id="city"
                value={formData.city}
                onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                disabled={!isEditing}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Contact */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Phone className="w-5 h-5 text-blue-600" />
            {t('admin.contactFhir')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="phone">{t('admin.phone')}</Label>
              <Input
                id="phone"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                disabled={!isEditing}
              />
            </div>
            <div>
              <Label htmlFor="email">{t('admin.email')}</Label>
              <Input
                id="email"
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                disabled={!isEditing}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Mutuelle */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-blue-600" />
            {t('admin.insuranceTitle')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="mutuelle">{t('admin.mutuelle')}</Label>
              <Input
                id="mutuelle"
                value={formData.mutuelle}
                onChange={(e) => setFormData({ ...formData, mutuelle: e.target.value })}
                disabled={!isEditing}
              />
            </div>
            <div>
              <Label htmlFor="numero_mutuelle">{t('admin.affiliationNumber')}</Label>
              <Input
                id="numero_mutuelle"
                value={formData.numero_mutuelle}
                onChange={(e) => setFormData({ ...formData, numero_mutuelle: e.target.value })}
                disabled={!isEditing}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Entourage et volontés de soins */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HeartHandshake className="w-6 h-6 text-blue-600" />
            {canSeeMedical ? 'Entourage et soins' : 'Entourage'}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="attending_physician">Médecin traitant habituel</Label>
              <Input
                id="attending_physician"
                value={formData.attending_physician}
                onChange={(e) => setFormData({ ...formData, attending_physician: e.target.value })}
                disabled={!isEditing}
              />
            </div>
            <div>
              <Label htmlFor="trusted_name">Personne de confiance</Label>
              <Input
                id="trusted_name"
                value={formData.trusted_name}
                onChange={(e) => setFormData({ ...formData, trusted_name: e.target.value })}
                disabled={!isEditing}
              />
            </div>
            <div>
              <Label htmlFor="trusted_relation">Lien avec le patient</Label>
              <Input
                id="trusted_relation"
                value={formData.trusted_relation}
                onChange={(e) => setFormData({ ...formData, trusted_relation: e.target.value })}
                disabled={!isEditing}
              />
            </div>
            <div>
              <Label htmlFor="trusted_phone">Téléphone de cette personne</Label>
              <Input
                id="trusted_phone"
                type="tel"
                value={formData.trusted_phone}
                onChange={(e) => setFormData({ ...formData, trusted_phone: e.target.value })}
                disabled={!isEditing}
              />
            </div>
          </div>
          {canSeeMedical && <><div>
            <Label htmlFor="care_wishes">Volontés de soins (déclaration anticipée, refus)</Label>
            <Textarea
              id="care_wishes"
              rows={3}
              value={formData.care_wishes}
              onChange={(e) => setFormData({ ...formData, care_wishes: e.target.value })}
              disabled={!isEditing || !canEditMedical}
            />
          </div>
          <div>
            <Label htmlFor="allergies">Allergies notées sur la fiche (texte libre)</Label>
            <Textarea
              id="allergies"
              rows={2}
              value={formData.allergies}
              onChange={(e) => setFormData({ ...formData, allergies: e.target.value })}
              disabled={!isEditing || !canEditMedical}
            />
            <p className="mt-1 text-sm text-muted-foreground">
              Séparer par des virgules. Le détail (réaction, gravité) se note dans Antécédents.
            </p>
          </div></>}
        </CardContent>
      </Card>

      {/* Consentement RGPD */}
      <GDPRConsentManager 
        patient={patient} 
        onUpdate={() => queryClient.invalidateQueries({ queryKey: ['patient', patient.id] })}
      />

      {/* Rappels ordonnances */}
      {canSeeMedical && <PrescriptionReminders patient={patient} />}

      {/* Communications patient */}
      <PatientCommunicationPanel patient={patient} />

    </div>
  );
}