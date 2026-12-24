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
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Shield,
  Save,
  X,
  RefreshCw,
  AlertTriangle,
  Lock,
  FileKey,

  Upload,
  CheckCircle,
  AlertCircle,
  ExternalLink,
  Calendar
} from 'lucide-react';
import { toast } from 'sonner';

import { validateIBAN, validateBIC, validateEmail, validatePhone } from '../components/utils/validators';
import AutoBackupService from '../components/backup/AutoBackupService';
import CabinetManager from '../components/cabinet/CabinetManager';
import LiaisonMedecinSecretaireTab from '../components/profile/LiaisonMedecinSecretaireTab';
import AccessibilitySettings from '../components/settings/AccessibilitySettings';
import { recordAudit } from '@/lib/auditLog';
import { getIntegration, STATUS } from '@/lib/integrationStatus';
import { createPageUrl } from '@/utils';
import { Link } from 'react-router-dom';

const FIELD_LABELS = {
  adresse_cabinet: 'adresse du cabinet',
  telephone_cabinet: 'téléphone',
  email: 'email',
  iban: 'IBAN',
  bic: 'BIC'
};

const MAX_LOGO_SIZE = 500 * 1024;

/** État réel du connecteur : la présence d'un certificat ne l'active pas. */
function IntegrationBadge({ service }) {
  const isLive = getIntegration(service)?.status === STATUS.LIVE;
  return (
    <Badge className={isLive ? 'bg-green-600' : 'bg-slate-500'}>
      {isLive ? 'Raccordé' : 'Simulé, non raccordé'}
    </Badge>
  );
}

export default function ProfilMedecinPage() {
  const [currentUser, setCurrentUser] = useState(null);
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
      toast.error('Erreur lors du chargement du profil');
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
      let errorMessage = 'Erreur lors de la sauvegarde';
      if (error?.message) {
        if (error.message.includes('IBAN')) {
          errorMessage = 'Le format de l\'IBAN est invalide';
        } else if (error.message.includes('phone') || error.message.includes('telephone')) {
          errorMessage = 'Le numéro de téléphone est invalide';
        } else if (error.message.includes('email')) {
          errorMessage = 'L\'adresse email est invalide';
        } else if (error.message.includes('required') || error.message.includes('obligatoire')) {
          errorMessage = 'Certains champs obligatoires ne sont pas remplis';
        } else if (error.message.includes('network') || error.message.includes('Network')) {
          errorMessage = 'Problème de connexion internet. Vérifiez votre connexion et réessayez.';
        } else if (error.message.includes('unauthorized') || error.message.includes('401')) {
          errorMessage = 'Votre session a expiré. Veuillez vous reconnecter.';
        } else {
          errorMessage = `Erreur: ${error.message}`;
        }
      }
      
      toast.error(errorMessage);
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

  const handleReset = () => {
    if (hasChanges && !confirm('Vos modifications non enregistrées seront perdues. Continuer ?')) return;
    setErrors({});
    loadProfile();
    toast.info('Données rechargées depuis le serveur');
  };

  const isAdmin = currentUser?.role === 'admin';
  const canEditIdentity = isAdmin;

  if (isLoading || !formData) {
    return (
      <div className="flex items-center justify-center h-64">
        <RefreshCw className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 pb-6 pt-2 lg:px-8">
      {/* En-tête */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold leading-tight md:text-3xl">Profil du médecin</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Gérez vos informations professionnelles et paramètres de facturation
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <Badge className="bg-purple-100 text-purple-800">
              Administrateur
            </Badge>
          )}
          <Badge variant="outline">
            INAMI: {formData.numero_inami || 'Non défini'}
          </Badge>
        </div>
      </div>

      {/* Alerte RBAC */}
      {!isAdmin && (
        <Alert className="bg-blue-50 border-blue-200">
          <Lock className="w-4 h-4 text-blue-600" />
          <AlertDescription className="text-blue-900">
            Les champs marqués <Lock className="inline h-3.5 w-3.5 align-[-2px]" aria-label="Champ réservé à l'administrateur" /> sont modifiables uniquement par un administrateur.
          </AlertDescription>
        </Alert>
      )}

      {/* Tabs */}
      <Tabs defaultValue="identite" className="w-full">
        <TabsList>
          <TabsTrigger value="identite">
            Identité
          </TabsTrigger>
          <TabsTrigger value="coordonnees">
            Coordonnées
          </TabsTrigger>
          <TabsTrigger value="cabinets">
            Cabinets
          </TabsTrigger>
          {isAdmin && (
            <TabsTrigger value="liaisons">
              Secrétaires
            </TabsTrigger>
          )}
          <TabsTrigger value="ehealth">
            eHealth
          </TabsTrigger>
          <TabsTrigger value="convention">
            Convention
          </TabsTrigger>
          <TabsTrigger value="facturation">
            Facturation
          </TabsTrigger>
          <TabsTrigger value="securite">
            Sécurité
          </TabsTrigger>
          <TabsTrigger value="backup">
            Sauvegarde
          </TabsTrigger>
          <TabsTrigger value="agenda">
            Agenda externe
          </TabsTrigger>
          <TabsTrigger value="accessibilite">
            Affichage
          </TabsTrigger>
        </TabsList>

        {/* Tab Identité */}
        <TabsContent value="identite">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between gap-3">
                <span>Informations d'identité</span>
                {!canEditIdentity && (
                  <Badge variant="outline" className="text-xs">
                    <Lock className="inline h-3.5 w-3.5 align-[-2px]" aria-label="Champ réservé à l'administrateur" /> Lecture seule
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Nom complet</Label>
                  <Input
                    value={formData.full_name}
                    disabled
                    className="bg-muted"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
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
                      ? <p className="text-xs text-red-600 mt-1">{v.error}</p>
                      : <p className="text-xs text-green-600 mt-1">Format valide, {inamiValidator.getCategory(formData.numero_inami)}</p>;
                  })()}
                  {!canEditIdentity && (
                    <p className="text-xs text-muted-foreground mt-1">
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
        </TabsContent>

        {/* Tab Coordonnées */}
        <TabsContent value="coordonnees">
          <Card>
            <CardHeader>
              <CardTitle>Coordonnées professionnelles</CardTitle>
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
                  <p className="text-xs text-red-600 mt-1">{errors.adresse_cabinet}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Téléphone cabinet *</Label>
                  <Input
                    value={formData.telephone_cabinet}
                    onChange={(e) => handleChange('telephone_cabinet', e.target.value)}
                    placeholder="+32 2 123 45 67"
                    className={errors.telephone_cabinet ? 'border-red-500' : ''}
                  />
                  {errors.telephone_cabinet && (
                    <p className="text-xs text-red-600 mt-1">{errors.telephone_cabinet}</p>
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
                  <p className="text-xs text-muted-foreground mt-1">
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

        {/* Tab Cabinets */}
        <TabsContent value="cabinets">
          <CabinetManager />
        </TabsContent>

        {/* Tab Liaisons Médecin/Secrétaire */}
        {isAdmin && (
          <TabsContent value="liaisons">
            <LiaisonMedecinSecretaireTab user={currentUser} />
          </TabsContent>
        )}

        {/* Tab eHealth */}
        <TabsContent value="ehealth">
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <FileKey className="w-5 h-5 text-blue-600" />
                  Certificat eHealth
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <Alert className="bg-blue-50 border-blue-200">
                  <AlertCircle className="w-4 h-4 text-blue-600" />
                  <AlertDescription className="text-blue-900">
                    Le certificat eHealth est nécessaire pour les communications sécurisées avec les services belges 
                    (MyCareNet, Recip-e, eHealthBox, etc.)
                  </AlertDescription>
                </Alert>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label>Numéro NIHII *</Label>
                    <Input
                      value={formData.ehealth_nihii}
                      onChange={(e) => handleChange('ehealth_nihii', e.target.value)}
                      placeholder="1-12345-67-890"
                      disabled={!canEditIdentity}
                      className={!canEditIdentity ? 'bg-muted' : ''}
                    />
                    <p className="text-xs text-muted-foreground mt-1">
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

                <div className="border-2 border-dashed border-slate-300 rounded-lg p-6">
                  <div className="text-center">
                    {formData.ehealth_certificate_url ? (
                      <div className="space-y-3">
                        <div className="flex items-center justify-center gap-2 text-green-600">
                          <CheckCircle className="w-8 h-8" />
                          <span className="text-lg font-semibold">Certificat installé</span>
                        </div>
                        {formData.ehealth_certificate_expiry && (
                          <p className="text-sm text-muted-foreground">
                            Expire le: <strong>{formData.ehealth_certificate_expiry}</strong>
                          </p>
                        )}
                        <Button variant="outline" size="sm" disabled>
                          <RefreshCw className="w-4 h-4 mr-2" />
                          Remplacer le certificat
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <Upload className="w-12 h-12 mx-auto text-slate-400" />
                        <div>
                          <p className="font-medium text-slate-700">Importer votre certificat eHealth</p>
                          <p className="text-sm text-muted-foreground">
                            Pas encore possible : les services eHealth ne sont pas raccordés
                          </p>
                        </div>
                        <Button variant="outline" size="sm" disabled>
                          <Upload className="w-4 h-4 mr-2" />
                          Choisir un fichier .p12 ou .pfx
                        </Button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 p-4 bg-muted rounded-lg">
                  <div>
                    <p className="font-medium">Obtenir un certificat eHealth</p>
                    <p className="text-sm text-muted-foreground">
                      Commandez votre certificat sur le portail eHealth
                    </p>
                  </div>
                  <Button variant="outline" asChild>
                    <a href="https://www.ehealth.fgov.be" target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="w-4 h-4 mr-2" />
                      Portail eHealth
                    </a>
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Services eHealth</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="p-4 bg-muted rounded-lg">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">MyCareNet</span>
                      <IntegrationBadge service="myCareNet" />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      eAttest, eFact, assurabilité
                    </p>
                  </div>
                  <div className="p-4 bg-muted rounded-lg">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">Recip-e</span>
                      <IntegrationBadge service="recipE" />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Prescriptions électroniques
                    </p>
                  </div>
                  <div className="p-4 bg-muted rounded-lg">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">eHealthBox</span>
                      <IntegrationBadge service="ehealthBox" />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Messagerie sécurisée
                    </p>
                  </div>
                  <div className="p-4 bg-muted rounded-lg">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">Hub RSW/Vitalink</span>
                      <IntegrationBadge service="hub" />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Accès dossiers patients
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Tab Convention */}
        <TabsContent value="convention">
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Statut conventionnement</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label>Statut de conventionnement</Label>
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
                  <p className="text-xs text-muted-foreground mt-2">
                    {formData.conventionnement === 'conventionne' && 
                      "Vous appliquez les tarifs INAMI officiels pour tous les patients."}
                    {formData.conventionnement === 'partiellement_conventionne' && 
                      "Vous appliquez les tarifs conventionnés pour certains patients (BIM, etc.)."}
                    {formData.conventionnement === 'non_conventionne' && 
                      "Vous êtes libre de fixer vos honoraires au-dessus des tarifs INAMI."}
                  </p>
                </div>

                <Alert className={formData.is_conventionne ? 'bg-blue-50 border-blue-200' : 'bg-orange-50 border-orange-200'}>
                  <AlertCircle className={`w-4 h-4 ${formData.is_conventionne ? 'text-blue-600' : 'text-orange-600'}`} />
                  <AlertDescription className={formData.is_conventionne ? 'text-blue-900' : 'text-orange-900'}>
                    {formData.is_conventionne 
                      ? "Les facturations utiliseront les tarifs conventionnés par défaut."
                      : "Vous pourrez modifier les honoraires lors de chaque facturation."}
                  </AlertDescription>
                </Alert>
              </CardContent>
            </Card>
          </div>
        </TabsContent>



        {/* Tab Facturation */}
        <TabsContent value="facturation">
          <Card>
            <CardHeader>
              <CardTitle>Paramètres de facturation</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>IBAN</Label>
                  <Input
                    value={formData.iban}
                    onChange={(e) => handleChange('iban', e.target.value.toUpperCase())}
                    placeholder="BE68 5390 0754 7034"
                    className={errors.iban ? 'border-red-500' : ''}
                  />
                  {errors.iban && (
                    <p className="text-xs text-red-600 mt-1">{errors.iban}</p>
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
                    <p className="text-xs text-red-600 mt-1">{errors.bic}</p>
                  )}
                </div>
              </div>

              <div>
                <Label>Mode de facturation par défaut</Label>
                <Select
                  value={formData.mode_facturation_defaut}
                  onValueChange={(value) => handleChange('mode_facturation_defaut', value)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="EATTEST">eAttest (Attestation électronique)</SelectItem>
                    <SelectItem value="EFACT">eFact (Tiers payant)</SelectItem>
                    <SelectItem value="PAPER">Papier (Exceptionnel)</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-sm text-muted-foreground mt-1">
                  Préférence enregistrée. Le mode se choisit encore à chaque facture ; eAttest et eFact sont simulés.
                </p>
              </div>

              <div>
                <Label>Texte personnalisé sur facture</Label>
                <Textarea
                  value={formData.texte_facture}
                  onChange={(e) => handleChange('texte_facture', e.target.value)}
                  placeholder="Conditions de paiement, etc."
                  rows={3}
                />
                <p className="text-sm text-muted-foreground mt-1">
                  Texte enregistré, mais pas encore imprimé sur les factures.
                </p>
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
                <p className="text-xs text-muted-foreground mt-1">
                  PNG ou JPG, max 500 Ko
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab Sécurité */}
        <TabsContent value="securite">
          <Card>
            <CardHeader>
              <CardTitle>Paramètres de sécurité</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Alert className="bg-blue-50 border-blue-200">
                <Shield className="w-4 h-4 text-blue-600" />
                <AlertDescription className="text-blue-900">
                  Gérez vos paramètres d'authentification à deux facteurs (2FA) dans la page{' '}
                  <Link to={createPageUrl('Securite')} className="text-blue-600 underline">Sécurité</Link>
                </AlertDescription>
              </Alert>

              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 bg-muted rounded-lg">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">Authentification 2FA</span>
                    <Badge className={mfaStatus?.enrolled ? 'bg-green-600' : mfaStatus ? 'bg-orange-600' : 'bg-slate-500'}>
                      {mfaStatus?.enrolled
                        ? 'Activée'
                        : mfaStatus ? 'Désactivée' : mfaStatus === undefined ? 'Vérification...' : 'État inconnu'}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Protection renforcée de votre compte
                  </p>
                </div>
                
                <div className="p-4 bg-muted rounded-lg">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">Codes de secours</span>
                    <Badge variant="outline">
                      {mfaStatus?.enrolled ? `${mfaStatus.remaining_backup_codes ?? 0} restant(s)` : 'Aucun'}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Accès d'urgence à votre compte
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab Backup */}
        <TabsContent value="backup">
          <AutoBackupService user={currentUser} />
        </TabsContent>

        {/* Tab Accessibilité */}
        <TabsContent value="accessibilite">
          <AccessibilitySettings />
        </TabsContent>

        {/* Tab Agenda Externe */}
        <TabsContent value="agenda">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-blue-600" />
                Agenda externe
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p>
                Google Agenda est le seul agenda externe relié. L'envoi est éteint par défaut : l'administrateur
                l'active dans Utilisateurs, onglet « Services externes », puis la connexion se fait depuis la page{' '}
                <Link to={createPageUrl('Agenda')} className="font-semibold text-primary underline">Agenda</Link>.
              </p>
              <p>Seules la date et l'heure sont envoyées, sous le titre « Rendez-vous ».</p>
              <p className="text-muted-foreground">Outlook, Doctolib et les flux iCal ne sont pas reliés.</p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Boutons action */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-muted rounded-xl border border-slate-200">
        <div className="flex items-center gap-2">
          {hasChanges && (
            <Badge className="bg-orange-100 text-orange-800">
              <AlertTriangle className="w-3 h-3 mr-1" />
              Modifications non sauvegardées
            </Badge>
          )}
        </div>
        
        <div className="flex flex-wrap justify-end gap-3">
          <Button
            variant="outline"
            onClick={handleReset}
            disabled={isSaving}
          >
            <RefreshCw className="w-4 h-4 mr-2" />
            Réinitialiser
          </Button>
          
          <Button
            variant="outline"
            onClick={handleCancel}
            disabled={!hasChanges || isSaving}
          >
            <X className="w-4 h-4 mr-2" />
            Annuler
          </Button>
          
          <Button
            onClick={handleSave}
            disabled={!hasChanges || isSaving}
            className="bg-blue-600 hover:bg-blue-700"
          >
            {isSaving ? (
              <>
                <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                Enregistrement...
              </>
            ) : (
              <>
                <Save className="w-4 h-4 mr-2" />
                Enregistrer
              </>
            )}
          </Button>
        </div>
      </div>


    </div>
  );
}