import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { inamiValidator } from '@/lib/inamiValidator';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Loader2, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';

import { validateIBAN, validateBIC, validateEmail, validatePhone } from '../components/utils/validators';
import AutoBackupService from '../components/backup/AutoBackupService';
import CabinetManager from '../components/cabinet/CabinetManager';
import LiaisonMedecinSecretaireTab from '../components/profile/LiaisonMedecinSecretaireTab';
import AutoReadSetup from '../components/eid/AutoReadSetup';
import PageHeader from '../components/PageHeader';
import AccessibilitySettings from '../components/settings/AccessibilitySettings';
import MyMeasuresSettings from '../components/measures/MyMeasuresSettings';
import { PERMISSIONS, usePermissions } from '../components/auth/RBACGuard';
import { recordAudit } from '@/lib/auditLog';
import { getIntegration, STATUS } from '@/lib/integrationStatus';
import { createPageUrl } from '@/utils';
import { Link, useSearchParams } from 'react-router-dom';

const FIELD_LABELS = {
  adresse_cabinet: 'adresse du cabinet',
  telephone_cabinet: 'téléphone',
  email: 'email',
  iban: 'IBAN',
  bic: 'BIC'
};

const MAX_LOGO_SIZE = 500 * 1024;

/** Les onglets, dans l'ordre où on les cherche. La clé sert aussi d'adresse (`?onglet=`). */
const TABS = [
  ['affichage', 'Affichage'],
  ['mesures', 'Mes mesures'],
  ['profil', 'Mon profil'],
  ['cabinet', 'Cabinet'],
  ['facturation', 'Facturation'],
  ['securite', 'Sécurité'],
  ['services', 'Services reliés'],
];

const EHEALTH_SERVICES = [
  ['myCareNet', 'MyCareNet', 'Attestations électroniques, tiers payant, assurabilité'],
  ['recipE', 'Recip-e', 'Ordonnances électroniques'],
  ['ehealthBox', 'eHealthBox', 'Messagerie sécurisée entre soignants'],
  ['hub', 'Réseau santé (RSW, Vitalink)', 'Documents des autres soignants'],
];

/** État réel du connecteur : la présence d'un certificat ne l'active pas. */
function IntegrationBadge({ service }) {
  const isLive = getIntegration(service)?.status === STATUS.LIVE;
  return (
    <Badge className={isLive ? 'bg-green-100 text-green-800' : 'bg-secondary text-muted-foreground'}>
      {isLive ? 'Relié' : 'Pas encore relié'}
    </Badge>
  );
}

export default function ProfilMedecinPage() {
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState(() => (TABS.some(([value]) => value === searchParams.get('onglet')) ? searchParams.get('onglet') : TABS[0][0]));
  const [currentUser, setCurrentUser] = useState(null);
  const { hasPermission } = usePermissions(currentUser);
  const [formData, setFormData] = useState(null);
  const [originalData, setOriginalData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [hasChanges, setHasChanges] = useState(false);
  const [errors, setErrors] = useState({});
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  // undefined : en cours de lecture ; null : état indisponible
  const [mfaStatus, setMfaStatus] = useState(undefined);

  useEffect(() => {
    loadProfile();
    base44.functions.invoke('mfa', { action: 'status' })
      .then(res => setMfaStatus(res?.data ?? null))
      .catch(() => setMfaStatus(null));
  }, []);

  useEffect(() => {
    if (formData && originalData) {
      const changed = JSON.stringify(formData) !== JSON.stringify(originalData);
      setHasChanges(changed);
    }
  }, [formData, originalData]);

  const loadProfile = async () => {
    setIsLoading(true);
    try {
      const user = await base44.auth.me();
      setCurrentUser(user);

      const profileData = {
        // Identité (immutable pour médecin)
        full_name: user.full_name || '',
        numero_inami: user.numero_inami || '',
        specialite: user.specialite || '',
        
        // Coordonnées (éditables)
        adresse_cabinet: user.adresse_cabinet || '',
        telephone_cabinet: user.telephone_cabinet || '',
        email: user.email || '',
        site_web: user.site_web || '',
        
        // Facturation (éditables)
        iban: user.iban || '',
        bic: user.bic || '',
        mode_facturation_defaut: user.mode_facturation_defaut || 'EATTEST',
        texte_facture: user.texte_facture || '',
        logo_url: user.logo_url || '',
        

        // eHealth
        ehealth_certificate_url: user.ehealth_certificate_url || '',
        ehealth_certificate_expiry: user.ehealth_certificate_expiry || '',
        ehealth_nihii: user.ehealth_nihii || '',
        ehealth_quality: user.ehealth_quality || 'doctor',
        

        // Conventionnement
        is_conventionne: user.is_conventionne !== false,
        conventionnement: user.conventionnement || 'conventionne'
      };

      setFormData(profileData);
      setOriginalData(JSON.parse(JSON.stringify(profileData)));
      return user;
    } catch (error) {
      console.error('Erreur chargement profil:', error);
      toast.error("Votre profil n'a pas pu être chargé", { description: plainError(error) });
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  const handleChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    
    // Un champ vidé ne doit pas garder l'erreur de son ancienne valeur
    if (!value) {
      setErrors(prev => ({ ...prev, [field]: null }));
    }

    // Validation en temps réel
    if (field === 'iban' && value) {
      const valid = validateIBAN(value);
      setErrors(prev => ({
        ...prev,
        iban: valid ? null : 'IBAN invalide'
      }));
    }
    
    if (field === 'email' && value) {
      const valid = validateEmail(value);
      setErrors(prev => ({
        ...prev,
        email: valid ? null : 'Email invalide'
      }));
    }
    
    if (field === 'telephone_cabinet' && value) {
      const valid = validatePhone(value);
      setErrors(prev => ({
        ...prev,
        telephone_cabinet: valid ? null : 'Téléphone invalide'
      }));
    }
  };

  const validateForm = () => {
    const newErrors = {};

    // Adresse obligatoire
    if (!formData.adresse_cabinet?.trim()) {
      newErrors.adresse_cabinet = 'Adresse du cabinet obligatoire';
    }

    // Téléphone obligatoire
    if (!formData.telephone_cabinet?.trim()) {
      newErrors.telephone_cabinet = 'Téléphone obligatoire';
    } else if (!validatePhone(formData.telephone_cabinet)) {
      newErrors.telephone_cabinet = 'Format téléphone invalide';
    }

    // Email valide
    if (formData.email && !validateEmail(formData.email)) {
      newErrors.email = 'Format email invalide';
    }

    // IBAN si fourni
    if (formData.iban && !validateIBAN(formData.iban)) {
      newErrors.iban = 'IBAN invalide';
    }

    if (formData.bic && !validateBIC(formData.bic)) {
      newErrors.bic = 'BIC invalide';
    }

    setErrors(newErrors);
    return Object.keys(newErrors);
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      toast.error('Le logo doit être une image PNG ou JPG');
      return;
    }
    if (file.size > MAX_LOGO_SIZE) {
      toast.error('Le logo dépasse 500 Ko');
      return;
    }

    setIsUploadingLogo(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      setFormData(prev => ({ ...prev, logo_url: file_url }));
      toast.success('Logo chargé : enregistrez le profil pour le conserver');
    } catch (error) {
      console.error('Envoi du logo impossible:', error);
      toast.error('Le logo n\'a pas pu être envoyé');
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleSave = async () => {
    const invalidFields = validateForm();
    if (invalidFields.length > 0) {
      // Les champs fautifs peuvent se trouver dans un autre onglet : on les nomme.
      toast.error('Veuillez corriger les erreurs', {
        description: `À vérifier : ${invalidFields.map(field => FIELD_LABELS[field] || field).join(', ')}`
      });
      return;
    }

    setIsSaving(true);

    try {
      // Préparer données à sauvegarder (whitelist selon rôle)
      const dataToSave = {
        // Coordonnées
        adresse_cabinet: formData.adresse_cabinet,
        telephone_cabinet: formData.telephone_cabinet,
        site_web: formData.site_web,
        
        // Facturation
        iban: formData.iban,
        bic: formData.bic,
        mode_facturation_defaut: formData.mode_facturation_defaut,
        texte_facture: formData.texte_facture,
        logo_url: formData.logo_url,
        
        // eHealth
        ehealth_certificate_url: formData.ehealth_certificate_url,
        ehealth_certificate_expiry: formData.ehealth_certificate_expiry,
        ehealth_nihii: formData.ehealth_nihii,
        ehealth_quality: formData.ehealth_quality,
        
        // Conventionnement
        is_conventionne: formData.is_conventionne,
        conventionnement: formData.conventionnement
      };

      // Le serveur refuse le numéro INAMI envoyé par un autre rôle.
      if (currentUser.role === 'admin') {
        dataToSave.numero_inami = formData.numero_inami;
        dataToSave.specialite = formData.specialite;
      }

      // Mise à jour via API
      await base44.auth.updateMe(dataToSave);

      // Audit log
      await recordAudit({
        user_email: currentUser.email,
        action: 'PROFILE_UPDATE',
        target_entity: 'User',
        target_id: currentUser.id,
        details: `Mise à jour profil médecin - Champs: ${Object.keys(dataToSave).join(', ')}`,
        timestamp: new Date().toISOString()
      });

      // Recharger, et contrôler que le serveur a bien conservé chaque champ modifié
      const saved = await loadProfile();
      const lost = saved
        ? Object.keys(dataToSave).filter(key =>
          dataToSave[key] !== originalData[key] && (saved[key] ?? '') !== (dataToSave[key] ?? ''))
        : [];
      if (lost.length > 0) {
        toast.warning('Profil enregistré en partie', {
          description: `Non conservé par le serveur : ${lost.join(', ')}`,
          duration: 10000
        });
      } else {
        toast.success('Profil mis à jour avec succès');
      }
      setHasChanges(false);

    } catch (error) {
      console.error('Erreur sauvegarde profil:', error);
      
      // Message d'erreur détaillé en français
      let errorMessage = plainError(error);
      if (error?.message) {
        if (error.message.includes('IBAN')) {
          errorMessage = 'Le format de l\'IBAN est invalide';
        } else if (error.message.includes('phone') || error.message.includes('telephone')) {
          errorMessage = 'Le numéro de téléphone est invalide';
        } else if (error.message.includes('email')) {
          errorMessage = 'L\'adresse email est invalide';
        } else if (error.message.includes('required') || error.message.includes('obligatoire')) {
          errorMessage = 'Certains champs obligatoires ne sont pas remplis';
        }
      }
      
      toast.error("Le profil n'a pas été enregistré", { description: errorMessage });
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    setFormData(JSON.parse(JSON.stringify(originalData)));
    setHasChanges(false);
    setErrors({});
    toast.info('Modifications annulées');
  };

  // Les mesures servent en consultation : le secrétariat n'en a pas.
  const tabs = TABS.filter(([value]) => value !== 'mesures' || hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA));
  const isAdmin = currentUser?.role === 'admin';
  const canEditIdentity = isAdmin;

  if (isLoading || !formData) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 pb-6 pt-2 lg:px-8">
      <PageHeader title="Paramètres" />

      <Tabs value={tabs.some(([value]) => value === tab) ? tab : tabs[0][0]} onValueChange={setTab} className="w-full">
        <TabsList>
          {tabs.map(([value, label]) => <TabsTrigger key={value} value={value}>{label}</TabsTrigger>)}
        </TabsList>

        <TabsContent value="affichage" className="space-y-5">
          <AccessibilitySettings />
          <Card>
            <CardHeader><CardTitle>Lecture automatique de la carte eID</CardTitle></CardHeader>
            <CardContent><AutoReadSetup /></CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="mesures"><MyMeasuresSettings /></TabsContent>

        <TabsContent value="profil" className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between gap-3">
                <span>Identité</span>
                {!canEditIdentity && (
                  <Badge variant="outline" className="text-xs">
                    <Lock className="inline h-3.5 w-3.5 align-[-2px]" aria-label="Champ réservé à l'administrateur" /> Lecture seule
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label>Nom complet</Label>
                  <Input
                    value={formData.full_name}
                    disabled
                    className="bg-muted"
                  />
                  <p className="text-sm text-muted-foreground mt-1">
                    Le nom est lié à votre compte de connexion
                  </p>
                </div>
                <div>
                  <Label>Numéro INAMI/NIHII <Lock className="inline h-3.5 w-3.5 align-[-2px]" aria-label="Champ réservé à l'administrateur" /></Label>
                  <Input
                    value={formData.numero_inami}
                    onChange={(e) => handleChange('numero_inami', e.target.value)}
                    disabled={!canEditIdentity}
                    placeholder="ex: 1-54785-04-562"
                    className={!canEditIdentity ? 'bg-muted' : ''}
                  />
                  {formData.numero_inami && (() => {
                    const v = inamiValidator.validate(formData.numero_inami);
                    return !v.isValid
                      ? <p className="text-sm text-red-700 mt-1">{v.error}</p>
                      : <p className="text-sm text-green-700 mt-1">Format valide, {inamiValidator.getCategory(formData.numero_inami)}</p>;
                  })()}
                  {!canEditIdentity && (
                    <p className="text-sm text-muted-foreground mt-1">
                      Seul l'administrateur du cabinet peut le modifier : ce numéro vous identifie sur les
                      ordonnances et les attestations. Demandez-lui la correction s'il est faux.
                    </p>
                  )}
                </div>
              </div>
              
              <div>
                <Label>Spécialité {!canEditIdentity && <Lock className="inline h-3.5 w-3.5 align-[-2px]" aria-label="Champ réservé à l'administrateur" />}</Label>
                <Select
                  value={formData.specialite}
                  onValueChange={(value) => handleChange('specialite', value)}
                  disabled={!canEditIdentity}
                >
                  <SelectTrigger className={!canEditIdentity ? 'bg-muted' : ''}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Médecine Générale">Médecine Générale</SelectItem>
                    <SelectItem value="Cardiologie">Cardiologie</SelectItem>
                    <SelectItem value="Dermatologie">Dermatologie</SelectItem>
                    <SelectItem value="Pédiatrie">Pédiatrie</SelectItem>
                    <SelectItem value="Psychiatrie">Psychiatrie</SelectItem>
                    <SelectItem value="Chirurgie">Chirurgie</SelectItem>
                    <SelectItem value="Autre">Autre</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Coordonnées</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>Adresse du cabinet *</Label>
                <Textarea
                  value={formData.adresse_cabinet}
                  onChange={(e) => handleChange('adresse_cabinet', e.target.value)}
                  placeholder="Rue, numéro, code postal, ville"
                  rows={3}
                  className={errors.adresse_cabinet ? 'border-red-500' : ''}
                />
                {errors.adresse_cabinet && (
                  <p className="text-sm text-red-700 mt-1">{errors.adresse_cabinet}</p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label>Téléphone cabinet *</Label>
                  <Input
                    value={formData.telephone_cabinet}
                    onChange={(e) => handleChange('telephone_cabinet', e.target.value)}
                    placeholder="+32 2 123 45 67"
                    className={errors.telephone_cabinet ? 'border-red-500' : ''}
                  />
                  {errors.telephone_cabinet && (
                    <p className="text-sm text-red-700 mt-1">{errors.telephone_cabinet}</p>
                  )}
                </div>
                <div>
                  <Label>Email professionnel</Label>
                  <Input
                    type="email"
                    value={formData.email}
                    disabled
                    className="bg-muted"
                  />
                  <p className="text-sm text-muted-foreground mt-1">
                    L'email est lié à votre compte
                  </p>
                </div>
              </div>

              <div>
                <Label>Site web (optionnel)</Label>
                <Input
                  value={formData.site_web}
                  onChange={(e) => handleChange('site_web', e.target.value)}
                  placeholder="https://www.example.com"
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="cabinet" className="space-y-8">
          <CabinetManager />
          {isAdmin && <LiaisonMedecinSecretaireTab user={currentUser} />}
        </TabsContent>

        <TabsContent value="facturation" className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Convention INAMI</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>Votre statut</Label>
                <Select
                  value={formData.conventionnement}
                  onValueChange={(value) => {
                    handleChange('conventionnement', value);
                    handleChange('is_conventionne', value === 'conventionne');
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="conventionne">Conventionné</SelectItem>
                    <SelectItem value="partiellement_conventionne">Partiellement conventionné</SelectItem>
                    <SelectItem value="non_conventionne">Non conventionné</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-sm text-muted-foreground mt-2">
                  {formData.conventionnement === 'conventionne' && 
                    "Vous appliquez les tarifs INAMI officiels pour tous les patients."}
                  {formData.conventionnement === 'partiellement_conventionne' && 
                    "Vous appliquez les tarifs conventionnés pour certains patients (BIM, etc.)."}
                  {formData.conventionnement === 'non_conventionne' && 
                    "Vous êtes libre de fixer vos honoraires au-dessus des tarifs INAMI."}
                </p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Compte et logo</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label>IBAN</Label>
                  <Input
                    value={formData.iban}
                    onChange={(e) => handleChange('iban', e.target.value.toUpperCase())}
                    placeholder="BE68 5390 0754 7034"
                    className={errors.iban ? 'border-red-500' : ''}
                  />
                  {errors.iban && (
                    <p className="text-sm text-red-700 mt-1">{errors.iban}</p>
                  )}
                </div>
                <div>
                  <Label>BIC (optionnel)</Label>
                  <Input
                    value={formData.bic}
                    onChange={(e) => handleChange('bic', e.target.value.toUpperCase())}
                    placeholder="GEBABEBB"
                    className={errors.bic ? 'border-red-500' : ''}
                  />
                  {errors.bic && (
                    <p className="text-sm text-red-700 mt-1">{errors.bic}</p>
                  )}
                </div>
              </div>

              <div>
                <Label htmlFor="logo-cabinet">Logo cabinet</Label>
                {formData.logo_url && (
                  <div className="flex items-center gap-3 my-2">
                    <img src={formData.logo_url} alt="Logo du cabinet" className="h-16 max-w-[160px] object-contain border rounded" />
                    <Button type="button" variant="ghost" size="sm" onClick={() => handleChange('logo_url', '')}>
                      Retirer
                    </Button>
                  </div>
                )}
                <Input
                  id="logo-cabinet"
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={handleLogoUpload}
                  disabled={isUploadingLogo}
                />
                <p className="text-sm text-muted-foreground mt-1">
                  PNG ou JPG, 500 Ko au plus
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="securite" className="space-y-5">
          <Card>
            <CardHeader><CardTitle>Connexion en deux étapes</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <p className="min-w-0 flex-1 basis-60">
                {mfaStatus === undefined ? 'Vérification…'
                  : !mfaStatus ? "L'état n'a pas pu être vérifié."
                    : mfaStatus.enrolled
                      ? `Activée. Codes de secours restants : ${mfaStatus.remaining_backup_codes ?? 0}.`
                      : 'Pas activée : votre mot de passe suffit pour entrer dans les dossiers.'}
              </p>
              <Button asChild variant={mfaStatus && !mfaStatus.enrolled ? 'default' : 'outline'}>
                <Link to={createPageUrl('Securite')}>{mfaStatus && !mfaStatus.enrolled ? 'Activer' : 'Gérer'}</Link>
              </Button>
            </CardContent>
          </Card>
          <AutoBackupService user={currentUser} />
        </TabsContent>

        <TabsContent value="services" className="space-y-5">
          <Card>
            <CardHeader><CardTitle>Services eHealth</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <ul className="divide-y">
                {EHEALTH_SERVICES.map(([service, name, purpose]) => (
                  <li key={service} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 first:pt-0">
                    <div className="min-w-0 flex-1 basis-48">
                      <p className="font-medium">{name}</p>
                      <p className="text-sm text-muted-foreground">{purpose}</p>
                    </div>
                    <IntegrationBadge service={service} />
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted-foreground">
                Pour les relier, il faudra un certificat eHealth, à demander sur le{' '}
                <a href="https://www.ehealth.fgov.be" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">portail eHealth</a>.
                L&apos;import du certificat n&apos;est pas encore possible dans FluxMed.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label>Numéro NIHII</Label>
                  <Input
                    value={formData.ehealth_nihii}
                    onChange={(e) => handleChange('ehealth_nihii', e.target.value)}
                    placeholder="1-12345-67-890"
                    disabled={!canEditIdentity}
                    className={!canEditIdentity ? 'bg-muted' : ''}
                  />
                  <p className="text-sm text-muted-foreground mt-1">
                    Numéro d'identification INAMI
                  </p>
                </div>
                <div>
                  <Label>Qualité eHealth</Label>
                  <Select
                    value={formData.ehealth_quality}
                    onValueChange={(value) => handleChange('ehealth_quality', value)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="doctor">Médecin</SelectItem>
                      <SelectItem value="dentist">Dentiste</SelectItem>
                      <SelectItem value="pharmacist">Pharmacien</SelectItem>
                      <SelectItem value="nurse">Infirmier</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Google Agenda</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              <p>
                Éteint par défaut. L&apos;administrateur l&apos;active dans Utilisateurs, onglet « Services externes », puis la connexion
                se fait depuis l&apos;<Link to={createPageUrl('Agenda')} className="underline underline-offset-2">agenda</Link>.
              </p>
              <p className="text-sm text-muted-foreground">Seules la date et l&apos;heure sont envoyées, sous le titre « Rendez-vous ».</p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {hasChanges && (
        <div className="sticky bottom-2 z-10 flex flex-wrap items-center justify-end gap-3 rounded-2xl border bg-card p-3 shadow-lg">
          <p className="mr-auto pl-1 text-sm">Modifications pas encore enregistrées</p>
          <Button variant="outline" onClick={handleCancel} disabled={isSaving}>Annuler</Button>
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving && <Loader2 className="animate-spin" />} Enregistrer
          </Button>
        </div>
      )}
    </div>
  );
}
