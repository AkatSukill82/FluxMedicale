import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle
} from '@/components/ui/dialog';
import {
  Shield,
  Smartphone,
  Key,
  Clock,
  AlertTriangle,
  CheckCircle,
  Loader2,
  Plus,
  Trash2,
  RefreshCw // New import
} from 'lucide-react';
import TOTPEnrollment from '../components/auth/TOTPEnrollment';
import { toast } from 'sonner';
import { format, isValid } from 'date-fns';
import { fr } from 'date-fns/locale';
import { recordAudit } from '@/lib/auditLog';
import EHealthCertificateManager from '@/components/ehealth/EHealthCertificateManager';
import EIDDiagnostic from '../components/eid/EIDDiagnostic';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'; // New import

const formatDate = (value, pattern) => {
  const date = value ? new Date(value) : null;
  return date && isValid(date) ? format(date, pattern, { locale: fr }) : null;
};

/** Appelle la fonction `mfa` et ramène toute erreur du serveur à un message lisible. */
async function callMfa(payload) {
  try {
    const res = await base44.functions.invoke('mfa', payload);
    const data = res?.data ?? res;
    if (data?.error) throw new Error(data.error);
    return data;
  } catch (error) {
    throw new Error(error?.response?.data?.error || error?.data?.error || error?.message || 'Service MFA indisponible');
  }
}

export default function SecuritePage() {
  const [user, setUser] = useState(null);
  // null tant que l'état n'est pas connu : ne jamais annoncer « désactivée » par défaut.
  const [mfaStatus, setMfaStatus] = useState(null);
  const [statusError, setStatusError] = useState(null);
  const [showEnrollment, setShowEnrollment] = useState(false);
  const [showDisable, setShowDisable] = useState(false);
  const [disableCode, setDisableCode] = useState('');
  const [disableError, setDisableError] = useState(null);
  const [isDisabling, setIsDisabling] = useState(false);


  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setStatusError(null);
    try {
      const [currentUser, status] = await Promise.all([
        base44.auth.me(),
        // Le facteur n'est lu qu'au travers du serveur : ni le secret chiffré ni
        // les empreintes des codes de secours n'arrivent dans le navigateur.
        callMfa({ action: 'status' })
      ]);
      setUser(currentUser);
      setMfaStatus(status);
    } catch (error) {
      console.error('Erreur chargement:', error);
      setMfaStatus(null);
      setStatusError(error.message);
    }
  };

  const handleEnrollmentComplete = () => {
    setShowEnrollment(false);
    loadData();
  };

  const closeDisable = () => {
    setShowDisable(false);
    setDisableCode('');
    setDisableError(null);
  };

  const handleDisableMFA = async (e) => {
    e.preventDefault();
    if (isDisabling) return;
    setIsDisabling(true);
    setDisableError(null);
    try {
      const result = await callMfa({ action: 'disable', code: disableCode.trim().toUpperCase() });
      if (result?.disabled !== true) throw new Error('La désactivation n\'a pas été confirmée par le serveur');

      recordAudit({
        action: 'MFA_REVOKE',
        target_entity: 'MFADevice',
        details: 'Désactivation de l\'authentification à deux facteurs'
      });
      toast.success('Authentification à deux facteurs désactivée');
      closeDisable();
      loadData();
    } catch (error) {
      setDisableError(error.message);
      setDisableCode('');
    } finally {
      setIsDisabling(false);
    }
  };

  const hasMFA = mfaStatus?.enrolled === true;
  const remainingCodes = mfaStatus?.remaining_backup_codes ?? 0;
  const enrolledAt = formatDate(mfaStatus?.enrolled_at, 'dd MMMM yyyy');
  const lastUsedAt = formatDate(mfaStatus?.last_used_at, 'dd/MM/yyyy HH:mm');

  if (showEnrollment) {
    return (
      <div className="max-w-4xl mx-auto p-6">
        <Button
          variant="ghost"
          onClick={() => setShowEnrollment(false)}
          className="mb-6"
        >
          ← Retour aux paramètres
        </Button>
        <TOTPEnrollment user={user} requiresCurrentCode={hasMFA} onComplete={handleEnrollmentComplete} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 pb-6 pt-2 lg:px-8">
      {/* En-tête */}
      <div>
        <h1 className="text-2xl font-semibold">Paramètres de sécurité</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Gérez votre authentification à deux facteurs (2FA) et vos autres paramètres de sécurité.
        </p>
      </div>

      {statusError && (
        <Alert className="border-red-200 bg-red-50">
          <AlertTriangle className="w-4 h-4 text-red-600" />
          <AlertDescription className="text-red-800 flex flex-wrap items-center justify-between gap-3">
            <span>État de la double authentification indisponible : {statusError}</span>
            <Button size="sm" variant="outline" onClick={loadData}>
              <RefreshCw className="w-4 h-4 mr-2" />
              Réessayer
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="general" className="w-full">
        <TabsList>
          <TabsTrigger value="general">Général</TabsTrigger>
          <TabsTrigger value="mfa">MFA</TabsTrigger>
          <TabsTrigger value="sessions">Sessions</TabsTrigger>
          <TabsTrigger value="eid">Carte eID</TabsTrigger>
          <TabsTrigger value="certificats">Certificats eHealth</TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="space-y-6">
          {/* Statut de sécurité global */}
          {mfaStatus && <Card className={hasMFA ? "border-green-200 bg-green-50" : "border-orange-200 bg-orange-50"}>
            <CardContent className="p-5">
              <div className="flex items-start gap-4">
                {hasMFA ? (
                  <>
                    <div className="w-12 h-12 shrink-0 bg-green-100 rounded-full flex items-center justify-center">
                      <CheckCircle className="w-6 h-6 text-green-600" />
                    </div>
                    <div className="flex-1">
                      <h3 className="font-semibold text-green-900 text-lg mb-1">
                        Authentification à deux facteurs activée
                      </h3>
                      <p className="text-green-700 text-sm">
                        Votre compte est protégé par un second facteur d'authentification (TOTP).
                        Niveau de sécurité: <strong>AAL2 (NIST SP 800-63B)</strong>
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="w-12 h-12 shrink-0 bg-orange-100 rounded-full flex items-center justify-center">
                      <AlertTriangle className="w-6 h-6 text-orange-600" />
                    </div>
                    <div className="flex-1">
                      <h3 className="font-semibold text-orange-900 text-lg mb-1">
                        Authentification à deux facteurs désactivée
                      </h3>
                      <p className="text-orange-700 text-sm mb-3">
                        Pour sécuriser votre compte et les données de santé sensibles,
                        nous recommandons fortement d'activer l'authentification à deux facteurs.
                      </p>
                      <Button
                        onClick={() => setShowEnrollment(true)}
                        className="bg-orange-600 hover:bg-orange-700"
                      >
                        <Shield className="w-4 h-4 mr-2" />
                        Activer la 2FA maintenant
                      </Button>
                    </div>
                  </>
                )}
              </div>
            </CardContent>
          </Card>}

          {/* Informations de sécurité */}
          <Card className="border-border bg-muted">
            <CardContent className="p-5">
              <h4 className="font-semibold text-foreground mb-4">Bonnes pratiques de sécurité</h4>
              <ul className="space-y-2 text-sm text-foreground">
                <li className="flex items-start gap-2">
                  <CheckCircle className="w-4 h-4 text-green-600 mt-0.5" />
                  <span>Utilisez une application d'authentification conforme (Google Authenticator, Microsoft Authenticator, FreeOTP, Yubico Authenticator)</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle className="w-4 h-4 text-green-600 mt-0.5" />
                  <span>Sauvegardez vos codes de secours dans un endroit sûr (hors ligne de préférence)</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle className="w-4 h-4 text-green-600 mt-0.5" />
                  <span>Ne partagez jamais vos codes TOTP ou vos codes de secours</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle className="w-4 h-4 text-green-600 mt-0.5" />
                  <span>Si vous changez de téléphone, remplacez votre appareil d'authentification avant de vous défaire de l'ancien</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle className="w-4 h-4 text-green-600 mt-0.5" />
                  <span>Assurez-vous que l'heure de votre appareil est synchronisée (NTP)</span>
                </li>
              </ul>

              <div className="mt-6 p-4 bg-white rounded-lg border border-border">
                <p className="text-xs text-muted-foreground text-center">
                  <strong>Conformité:</strong> TOTP (RFC 6238) • Clock-skew tolérance ±30s • Rate-limit 5/15min<br />
                  NIST SP 800-63B (AAL2) • OWASP Authentication Guidelines
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="mfa" className="space-y-6">
          {mfaStatus && !hasMFA && (
            <Card>
              <CardContent className="p-5 flex flex-wrap items-center justify-between gap-4">
                <p className="text-foreground">Aucun appareil d'authentification n'est configuré sur votre compte.</p>
                <Button onClick={() => setShowEnrollment(true)}>
                  <Shield className="w-4 h-4 mr-2" />
                  Activer la 2FA
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Facteur actif : un seul à la fois, le serveur révoque le précédent */}
          {hasMFA && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Smartphone className="w-5 h-5" />
                  Mon appareil d'authentification
                </CardTitle>
                <CardDescription>
                  Un seul appareil est actif à la fois. En configurer un nouveau remplace le précédent.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4 p-4 border rounded-lg">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 shrink-0 bg-purple-100 rounded-lg flex items-center justify-center">
                      <Shield className="w-6 h-6 text-purple-600" />
                    </div>
                    <div>
                      <h4 className="font-semibold text-foreground">Application d'authentification (TOTP)</h4>
                      <div className="flex flex-wrap items-center gap-3 mt-1 text-sm text-muted-foreground">
                        {enrolledAt && (
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            Ajoutée le {enrolledAt}
                          </span>
                        )}
                        {lastUsedAt && (
                          <span className="flex items-center gap-1">
                            <CheckCircle className="w-3 h-3 text-green-600" />
                            Dernière utilisation : {lastUsedAt}
                          </span>
                        )}
                      </div>
                      <div className="mt-2">
                        <Badge className="bg-green-100 text-green-800">
                          RFC 6238 • 6 chiffres • 30s
                        </Badge>
                      </div>
                    </div>
                  </div>
                  <Button variant="destructive" size="sm" onClick={() => setShowDisable(true)}>
                    <Trash2 className="w-4 h-4 mr-2" />
                    Désactiver
                  </Button>
                </div>

                <Button
                  variant="outline"
                  onClick={() => setShowEnrollment(true)}
                  className="w-full"
                >
                  <Plus className="w-4 h-4 mr-2" />
                  Remplacer par un nouvel appareil
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Codes de secours */}
          {hasMFA && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Key className="w-5 h-5" />
                  Codes de secours
                </CardTitle>
                <CardDescription>
                  Utilisez ces codes pour accéder à votre compte si vous perdez l'accès à votre application d'authentification
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Alert className={remainingCodes <= 2 ? 'bg-orange-50 border-orange-200' : 'bg-blue-50 border-blue-200'}>
                  <AlertDescription className={remainingCodes <= 2 ? 'text-orange-900' : 'text-blue-900'}>
                    <strong>{remainingCodes} code(s) de secours restant(s).</strong> Chaque code ne sert qu'une seule fois.
                  </AlertDescription>
                </Alert>
                <p className="text-sm text-muted-foreground">
                  Les codes ne sont affichés qu'une fois, à leur création : ils ne peuvent plus être téléchargés
                  ensuite. Pour en obtenir de nouveaux, reconfigurez votre application d'authentification.
                </p>
                <Button variant="outline" onClick={() => setShowEnrollment(true)}>
                  <RefreshCw className="w-4 h-4 mr-2" />
                  Obtenir de nouveaux codes
                </Button>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="sessions">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Smartphone className="w-5 h-5" />
                Durée de la vérification
              </CardTitle>
              <CardDescription>
                Quand le second facteur vous est redemandé
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Alert className="bg-muted border-border">
                <AlertDescription className="text-foreground">
                  Lorsque la 2FA est active, le code est demandé dans chaque nouvel onglet, puis après 12 heures.
                  Aucun appareil n'est mémorisé : fermer l'onglet suffit pour qu'un code soit de nouveau exigé.
                </AlertDescription>
              </Alert>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="eid">
          <Card>
            <CardHeader>
              <CardTitle>Lecture de la carte eID sur ce poste</CardTitle>
            </CardHeader>
            <CardContent>
              <EIDDiagnostic />
            </CardContent>
          </Card>
        </TabsContent>
        {/* Certificats eHealth du praticien : identifiants de
            connexion aux services, pas des documents patient. */}
        <TabsContent value="certificats">
          <EHealthCertificateManager />
        </TabsContent>
      </Tabs>

      <Dialog open={showDisable} onOpenChange={(open) => !open && !isDisabling && closeDisable()}>
        <DialogContent>
          <form onSubmit={handleDisableMFA} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Désactiver la double authentification</DialogTitle>
              <DialogDescription>
                Votre compte ne sera plus protégé que par votre mot de passe. Confirmez avec le code de votre
                application, ou avec un code de secours.
              </DialogDescription>
            </DialogHeader>
            <Input
              value={disableCode}
              onChange={(e) => setDisableCode(e.target.value)}
              placeholder="000000"
              aria-label="Code d'authentification ou code de secours"
              autoComplete="one-time-code"
              className="text-center font-mono text-lg"
              autoFocus
            />
            {disableError && <p role="alert" className="text-sm text-red-700">{disableError}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeDisable} disabled={isDisabling}>Annuler</Button>
              <Button type="submit" variant="destructive" disabled={!disableCode.trim() || isDisabling}>
                {isDisabling && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Désactiver
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}