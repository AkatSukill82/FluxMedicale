import React, { useState, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { plainError } from '@/lib/plainError';
import {
  Shield,
  FileKey,
  AlertTriangle,
  CheckCircle,
  ExternalLink,
  Info,
  Trash2,
  HelpCircle
} from 'lucide-react';
import { toast } from 'sonner';

export default function EHealthCertificateManager() {
  const [certificate, setCertificate] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const fileInputRef = useRef(null);

  // Contrôle du format uniquement. Lire l'émetteur, la validité ou vérifier le mot de
  // passe demande une bibliothèque PKCS#12 : rien de tout cela n'est affirmé ici.
  const detectCertificateType = (filename) => {
    const lower = filename.toLowerCase();
    if (lower.includes('auth')) return 'authentication';
    if (lower.includes('sign')) return 'signature';
    if (lower.includes('encrypt')) return 'encryption';
    return 'ehealth';
  };

  const handleFileSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCertificate(null);
    setError(null);

    if (!file.name.match(/\.(p12|pfx)$/i)) {
      setError('Veuillez sélectionner un fichier .p12 ou .pfx');
      return;
    }

    setLoading(true);
    try {
      const entete = new Uint8Array(await file.slice(0, 1).arrayBuffer());
      // Un fichier PKCS#12 commence par une séquence ASN.1 (0x30)
      if (entete[0] !== 0x30) {
        throw new Error('Format de fichier invalide. Veuillez fournir un fichier .p12 ou .pfx valide.');
      }
      setCertificate({
        fileName: file.name,
        fileSize: file.size,
        type: detectCertificateType(file.name),
        status: 'recognized'
      });
    } catch (err) {
      setError(plainError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    setCertificate(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    toast.info('Fichier retiré');
  };

  const getCertificateTypeBadge = (type) => {
    const types = {
      authentication: { label: 'Authentification', color: 'bg-blue-100 text-blue-800' },
      signature: { label: 'Signature', color: 'bg-purple-100 text-purple-800' },
      encryption: { label: 'Chiffrement', color: 'bg-indigo-100 text-indigo-800' },
      ehealth: { label: 'eHealth', color: 'bg-green-100 text-green-800' }
    };
    const t = types[type] || types.ehealth;
    return <Badge className={t.color}>{t.label}</Badge>;
  };

  return (
    <div className="space-y-6">
      <Tabs defaultValue="import" className="w-full">
        <TabsList>
          <TabsTrigger value="import">Contrôle du fichier</TabsTrigger>
          <TabsTrigger value="details" disabled={!certificate}>
            Détails
          </TabsTrigger>
          <TabsTrigger value="help">Aide & Obtention</TabsTrigger>
        </TabsList>

        {/* Import Tab */}
        <TabsContent value="import" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileKey className="w-5 h-5" />
                Contrôler un certificat P12
              </CardTitle>
              <CardDescription>
                Vérifiez que votre fichier est bien au format attendu. Les services eHealth ne sont pas encore raccordés à l'application.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Alert>
                <Shield className="w-4 h-4" />
                <AlertDescription>
                  <strong>Sécurité :</strong> Le fichier est examiné dans votre navigateur. Il n'est ni envoyé
                  au serveur, ni conservé, et son mot de passe ne vous est pas demandé.
                </AlertDescription>
              </Alert>

              {/* File Input */}
              <div className="space-y-2">
                <Label htmlFor="certificate">Fichier certificat (.p12 / .pfx)</Label>
                <Input
                  ref={fileInputRef}
                  id="certificate"
                  type="file"
                  accept=".p12,.pfx"
                  onChange={handleFileSelect}
                  className="cursor-pointer"
                />
              </div>

              {error && (
                <Alert variant="destructive">
                  <AlertTriangle className="w-4 h-4" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              {/* Actions */}
              <div className="flex gap-3">
                {loading && <span className="text-sm text-muted-foreground">Lecture...</span>}
                {certificate && (
                  <Button variant="outline" onClick={handleClear}>
                    <Trash2 className="w-4 h-4 mr-2" /> Effacer
                  </Button>
                )}
              </div>

              {/* Current Certificate Summary */}
              {certificate && (
                <div className="mt-4 p-4 bg-blue-50 rounded-lg border border-blue-200">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <CheckCircle className="w-5 h-5 text-blue-600" />
                      <span className="font-medium">Format de fichier reconnu</span>
                    </div>
                    <div className="flex gap-2">
                      <Badge className="bg-yellow-100 text-yellow-800">Validité non vérifiée</Badge>
                      {getCertificateTypeBadge(certificate.type)}
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground mt-1">{certificate.fileName}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Details Tab */}
        <TabsContent value="details" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Info className="w-5 h-5" />
                Détails du certificat
              </CardTitle>
            </CardHeader>
            <CardContent>
              {certificate ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <Label className="text-muted-foreground">Fichier</Label>
                      <p className="break-all">{certificate.fileName}</p>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-muted-foreground">Taille</Label>
                      <p>{(certificate.fileSize / 1024).toFixed(1)} Ko</p>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-muted-foreground">Type (d'après le nom du fichier)</Label>
                      <div>{getCertificateTypeBadge(certificate.type)}</div>
                    </div>
                  </div>
                  <Alert>
                    <Info className="w-4 h-4" />
                    <AlertDescription>
                      Le titulaire, l'émetteur et les dates de validité ne sont pas lus par l'application. Vérifiez-les dans le portail eHealth ou dans le gestionnaire de certificats de votre ordinateur.
                    </AlertDescription>
                  </Alert>
                </div>
              ) : (
                <p className="text-muted-foreground">Aucun fichier sélectionné</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Help Tab */}
        <TabsContent value="help" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <HelpCircle className="w-5 h-5" />
                Comment obtenir un certificat eHealth
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <Alert>
                <Info className="w-4 h-4" />
                <AlertDescription>
                  Les certificats eHealth sont délivrés gratuitement aux professionnels de santé enregistrés en Belgique.
                </AlertDescription>
              </Alert>

              <div className="space-y-4">
                <div className="p-4 border rounded-lg">
                  <h3 className="font-semibold flex items-center gap-2 mb-2">
                    <span className="w-6 h-6 shrink-0 rounded-full bg-blue-100 text-blue-800 flex items-center justify-center text-sm">1</span>
                    Prérequis
                  </h3>
                  <ul className="text-sm text-muted-foreground space-y-1 ml-8">
                    <li>• Numéro INAMI actif</li>
                    <li>• Carte d'identité électronique belge (eID)</li>
                    <li>• Lecteur de carte eID</li>
                  </ul>
                </div>

                <div className="p-4 border rounded-lg">
                  <h3 className="font-semibold flex items-center gap-2 mb-2">
                    <span className="w-6 h-6 shrink-0 rounded-full bg-blue-100 text-blue-800 flex items-center justify-center text-sm">2</span>
                    Demander le certificat
                  </h3>
                  <p className="text-sm text-muted-foreground ml-8 mb-3">
                    Connectez-vous au portail eHealth avec votre eID pour demander vos certificats :
                  </p>
                  <Button variant="outline" className="sm:ml-8" asChild>
                    <a href="https://www.ehealth.fgov.be/ehealthplatform/fr/service-certificats-ehealth" target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="w-4 h-4 mr-2" />
                      Gérer mes certificats eHealth
                    </a>
                  </Button>
                </div>

                <div className="p-4 border rounded-lg">
                  <h3 className="font-semibold flex items-center gap-2 mb-2">
                    <span className="w-6 h-6 shrink-0 rounded-full bg-blue-100 text-blue-800 flex items-center justify-center text-sm">3</span>
                    Types de certificats
                  </h3>
                  <div className="sm:ml-8 space-y-2">
                    <div className="flex items-start gap-2">
                      <Badge className="bg-blue-100 text-blue-800 mt-0.5">Auth</Badge>
                      <div>
                        <span className="font-medium">Certificat d'authentification</span>
                        <p className="text-sm text-muted-foreground">Pour s'identifier auprès des services eHealth</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <Badge className="bg-purple-100 text-purple-800 mt-0.5">Sign</Badge>
                      <div>
                        <span className="font-medium">Certificat de signature</span>
                        <p className="text-sm text-muted-foreground">Pour signer électroniquement les documents</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <Badge className="bg-indigo-100 text-indigo-800 mt-0.5">Enc</Badge>
                      <div>
                        <span className="font-medium">Certificat de chiffrement</span>
                        <p className="text-sm text-muted-foreground">Pour le chiffrement des données sensibles</p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-4 border rounded-lg">
                  <h3 className="font-semibold flex items-center gap-2 mb-2">
                    <span className="w-6 h-6 shrink-0 rounded-full bg-blue-100 text-blue-800 flex items-center justify-center text-sm">4</span>
                    Télécharger et sauvegarder
                  </h3>
                  <ul className="text-sm text-muted-foreground space-y-1 ml-8">
                    <li>• Téléchargez le fichier .p12</li>
                    <li>• Notez le mot de passe fourni (ne peut pas être récupéré)</li>
                    <li>• Conservez le certificat en lieu sûr (clé USB chiffrée, etc.)</li>
                    <li>• Ne donnez son mot de passe à personne, pas même à votre secrétariat : autorisez-le plutôt dans Paramètres, onglet « Cabinet »</li>
                    <li>• Le certificat est valide 3 ans</li>
                  </ul>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 pt-4 border-t">
                <Button variant="outline" asChild>
                  <a href="https://www.ehealth.fgov.be" target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="w-4 h-4 mr-2" />
                    eHealth Belgium
                  </a>
                </Button>
                <Button variant="outline" asChild>
                  <a href="https://www.ehealth.fgov.be/ehealthplatform/fr/support" target="_blank" rel="noopener noreferrer">
                    <HelpCircle className="w-4 h-4 mr-2" />
                    Aide eHealth
                  </a>
                </Button>
                <Button variant="outline" asChild>
                  <a href="tel:+3227885155">
                    <Info className="w-4 h-4 mr-2" />
                    Support : 02 788 51 55
                  </a>
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}