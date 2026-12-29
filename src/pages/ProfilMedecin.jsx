import React, { useState, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { checkInami, inamiDigits } from '@/lib/inami';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Ellipsis, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';
import { uploadLogo } from '@/lib/privateFiles';

import { validateIBAN, validateBIC, validateEmail, validatePhone } from '../components/utils/validators';
import AutoBackupService from '../components/backup/AutoBackupService';
import PracticeExport from '../components/dossier/PracticeExport';
import OldRecordsDialog from '../components/gdpr/OldRecordsDialog';
import CabinetEntries from '../components/cabinet/CabinetEntries';
import { isMember } from '@/lib/practice';
import CabinetManager from '../components/cabinet/CabinetManager';
import { identityOf, isNumberLocked, saveAccount, saveInami } from '../components/profile/identity';
import IdentityFields from '../components/profile/IdentityFields';
import AskDoctors from '../components/secretariat/AskDoctors';
import BillingMandates from '../components/secretariat/BillingMandates';
import Trainees from '../components/internship/Trainees';
import AutoReadSetup from '../components/eid/AutoReadSetup';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import AccessibilitySettings from '../components/settings/AccessibilitySettings';
import MyMeasuresSettings from '../components/measures/MyMeasuresSettings';
import { PERMISSIONS, usePermissions } from '../components/auth/RBACGuard';
import { useI18n } from '@/components/i18n/i18nContext';
import { recordAudit } from '@/lib/auditLog';
import { getIntegration, STATUS } from '@/lib/integrationStatus';
import { createPageUrl } from '@/utils';
import { Link, useSearchParams } from 'react-router-dom';
import { LoadingPage } from '@/components/Loading';

const FIELD_LABELS = {
  numero_inami: 'numéro INAMI',
  adresse_cabinet: 'adresse du cabinet',
  telephone_cabinet: 'téléphone',
  email: 'email',
  iban: 'IBAN',
  bic: 'BIC'
};

const MAX_LOGO_SIZE = 500 * 1024;
// Deux cartes côte à côte sur un grand écran, une carte seule prend toute la largeur.
const CARDS = 'grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-2 xl:[&>:only-child]:col-span-2';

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
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState(() => (TABS.some(([value]) => value === searchParams.get('onglet')) ? searchParams.get('onglet') : TABS[0][0]));
  // Ouvert depuis « ⋯ », ou par la notification qui signale ces dossiers.
  const [showsOld, setShowsOld] = useState(() => searchParams.has('conservation'));
  const queryClient = useQueryClient();
  const [currentUser, setCurrentUser] = useState(null);
  const { hasPermission } = usePermissions(currentUser);
  const [formData, setFormData] = useState(null);
  const [originalData, setOriginalData] = useState(null);
  const isAdmin = currentUser?.role === 'admin';
  const isDoctor = isAdmin || currentUser?.role === 'editor';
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
        full_name: user.full_name || '',
        ...identityOf(user),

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

    if (isDoctor && inamiDigits(formData.numero_inami) !== inamiDigits(originalData.numero_inami)) {
      const { error } = checkInami(formData.numero_inami);
      if (error) newErrors.numero_inami = error;
    }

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
    if (file.size > MAX_LOGO_SIZE) {
      toast.error('Le logo dépasse 500 Ko');
      return;
    }

    setIsUploadingLogo(true);
    try {
      const logo_url = await uploadLogo(file);
      setFormData(prev => ({ ...prev, logo_url }));
      toast.success('Logo chargé : enregistrez le profil pour le conserver');
    } catch (error) {
      console.error('Envoi du logo impossible:', error);
      toast.error('Le logo n\'a pas pu être envoyé', { description: plainError(error) });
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
        mode_facturation_defaut: formData.mode_facturation_defaut,
        texte_facture: formData.texte_facture,
        logo_url: formData.logo_url,
        
        // eHealth
        ehealth_certificate_url: formData.ehealth_certificate_url,
        ehealth_certificate_expiry: formData.ehealth_certificate_expiry,
        
        // Conventionnement
        is_conventionne: formData.is_conventionne,
        conventionnement: formData.conventionnement
      };

      if (isDoctor) {
        dataToSave.specialite = formData.specialite;
        dataToSave.accredite = formData.accredite;
        await saveInami(originalData.numero_inami, formData.numero_inami);
      }

      await saveAccount(originalData, { iban: formData.iban.trim(), bic: formData.bic.trim() });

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
      queryClient.invalidateQueries({ queryKey: ['currentUser'] });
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

  if (isLoading || !formData) {
    return (
      <LoadingPage label="Chargement des paramètres" />
    );
  }

  return (
    <Page className="space-y-5">
      <PageHeader title={t('nav.settings')}>
        {isDoctor && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Autres réglages"><Ellipsis /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setShowsOld(true)}>Dossiers de plus de 30 ans</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </PageHeader>
      {isDoctor && showsOld && <OldRecordsDialog onClose={() => setShowsOld(false)} />}

      <Tabs value={tabs.some(([value]) => value === tab) ? tab : tabs[0][0]} onValueChange={setTab} className="w-full">
        <TabsList>
          {tabs.map(([value, label]) => <TabsTrigger key={value} value={value}>{label}</TabsTrigger>)}
        </TabsList>

        <TabsContent value="affichage" className={CARDS}>
          <AccessibilitySettings />
          <Card>
            <CardHeader><CardTitle>Lecture automatique de la carte eID</CardTitle></CardHeader>
            <CardContent><AutoReadSetup /></CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="mesures"><MyMeasuresSettings /></TabsContent>

        <TabsContent value="profil" className={CARDS}>
          <Card>
            <CardHeader>
              <CardTitle>Identité</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="profil-nom">Nom complet</Label>
                <Input id="profil-nom" value={formData.full_name} disabled className="bg-muted" />
                <p className="text-sm text-muted-foreground mt-1">Le nom est lié à votre compte de connexion.</p>
              </div>
              {isDoctor && (
                <IdentityFields
                  value={formData}
                  onChange={(changes) => setFormData((known) => ({ ...known, ...changes }))}
                  isNumberLocked={isNumberLocked(currentUser)}
                />
              )}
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
          <CabinetEntries />
          <CabinetManager />
          {isDoctor ? <><BillingMandates user={currentUser} /><Trainees user={currentUser} /></> : <AskDoctors user={currentUser} />}
        </TabsContent>

        <TabsContent value="facturation" className={CARDS}>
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

        <TabsContent value="securite" className={CARDS}>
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
          {(isAdmin || (isDoctor && !isMember(currentUser))) && <PracticeExport user={currentUser} />}
        </TabsContent>

        <TabsContent value="services" className={CARDS}>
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
    </Page>
  );
}
