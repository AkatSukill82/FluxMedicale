import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { 
  Upload, 
  FileText, 
  CheckCircle, 
  AlertTriangle, 
  Loader2,
  Shield,
  Database
} from 'lucide-react';
import { toast } from 'sonner';
import { recordAudit } from '@/lib/auditLog';
import { uploadPrivateFile } from '@/lib/privateFiles';

const MAX_FILE_SIZE = 500 * 1024 * 1024; // 500MB max

// Seuls types acceptés par ImportSession.file_type
const FILE_TYPES = { pmf: 'PMF', smf: 'SMF', xml: 'KMEHR' };
const detectFileType = (filename) => FILE_TYPES[filename.split('.').pop().toLowerCase()];

export default function ImportUploader({ onImportComplete }) {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('idle'); // idle, uploading, processing, complete, error

  const handleFileSelect = (e) => {
    const selectedFile = e.target.files[0];
    e.target.value = ''; // permettre de resélectionner le même fichier
    if (!selectedFile) return;

    // Vérifier la taille
    if (selectedFile.size > MAX_FILE_SIZE) {
      toast.error(`Fichier trop volumineux (max ${MAX_FILE_SIZE / 1024 / 1024}MB)`);
      return;
    }

    // Vérifier le type
    if (!detectFileType(selectedFile.name)) {
      toast.error('Type de fichier non supporté : fichiers PMF, SMF ou KMEHR (.xml) uniquement');
      return;
    }

    setFile(selectedFile);
    setStatus('idle');
    setProgress(0);
  };

  const uploadFile = async (file) => {
    setProgress(5);
    // Le service n'indique pas l'avancement : progression indicative
    const progressInterval = setInterval(() => {
      setProgress(prev => Math.min(prev + 5, 80));
    }, 400);
    try {
      return await uploadPrivateFile(file);
    } catch (error) {
      console.error('Upload error:', error);
      throw new Error('Erreur lors de l\'envoi du fichier');
    } finally {
      clearInterval(progressInterval);
    }
  };

  const handleUpload = async () => {
    if (!file) return;

    setUploading(true);
    setStatus('uploading');

    try {
      const user = await base44.auth.me();

      // 1. Upload le fichier
      const fileUri = await uploadFile(file);
      
      // 2. Créer une session d'import
      setStatus('processing');
      const session = await base44.entities.ImportSession.create({
        file_name: file.name,
        file_type: detectFileType(file.name),
        file_size: file.size,
        file_url: fileUri,
        status: 'Uploaded',
        user_email: user.email
      });

      setProgress(100);
      setStatus('complete');
      
      // Logger l'import
      await recordAudit({
        user_email: user.email,
        action: 'PATIENT_DATA_IMPORT',
        target_entity: 'ImportSession',
        target_id: session.id,
        // Pas de nom de fichier : il contient souvent celui du patient
        details: `Dépôt d'un fichier de dossiers patients (${detectFileType(file.name)}, ${(file.size / 1024 / 1024).toFixed(2)} Mo)`,
        timestamp: new Date().toISOString()
      });

      toast.success('Fichier déposé. L\'extraction des dossiers n\'est pas encore disponible.');
      
      if (onImportComplete) {
        onImportComplete(session);
      }
    } catch (error) {
      console.error('Import error:', error);
      setStatus('error');
      toast.error(error.message || 'Erreur lors de l\'import');
    } finally {
      setUploading(false);
    }
  };

  const getStatusIcon = () => {
    switch (status) {
      case 'uploading':
        return <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />;
      case 'processing':
        return <Database className="w-6 h-6 text-blue-600 animate-pulse" />;
      case 'complete':
        return <CheckCircle className="w-6 h-6 text-green-600" />;
      case 'error':
        return <AlertTriangle className="w-6 h-6 text-red-600" />;
      default:
        return <Upload className="w-6 h-6 text-slate-400" />;
    }
  };

  const getStatusText = () => {
    switch (status) {
      case 'uploading':
        return 'Upload en cours...';
      case 'processing':
        return 'Enregistrement...';
      case 'complete':
        return 'Fichier déposé';
      case 'error':
        return 'Erreur lors de l\'import';
      default:
        return 'Sélectionnez un fichier';
    }
  };

  return (
    <Card className="border-2 border-dashed">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-blue-600" />
          Import Sécurisé de Dossier Patient
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <Alert className="bg-blue-50 border-blue-200">
          <Shield className="w-5 h-5 text-blue-600" />
          <AlertDescription className="text-blue-900">
            <p className="font-semibold mb-1">Dépôt de fichier</p>
            <ul className="text-sm space-y-1">
              <li>Fichiers PMF, SMF ou KMEHR (.xml), jusqu'à 500 Mo</li>
              <li>Stockage privé, dépôt inscrit au journal d'audit</li>
              <li>L'extraction automatique des patients n'est pas encore disponible</li>
            </ul>
          </AlertDescription>
        </Alert>

        <div className="space-y-4">
          <div className="flex items-center justify-center w-full">
            <label className="flex flex-col items-center justify-center w-full h-48 border-2 border-dashed rounded-lg cursor-pointer bg-slate-50 hover:bg-slate-100 transition-colors">
              <div className="flex flex-col items-center justify-center pt-5 pb-6">
                {getStatusIcon()}
                <p className="mb-2 text-sm font-semibold text-slate-700">
                  {getStatusText()}
                </p>
                {file && status === 'idle' && (
                  <div className="text-center">
                    <FileText className="w-8 h-8 mx-auto mb-2 text-blue-600" />
                    <p className="text-sm font-medium">{file.name}</p>
                    <p className="text-xs text-slate-500">
                      {(file.size / 1024 / 1024).toFixed(2)} MB
                    </p>
                  </div>
                )}
                {!file && status === 'idle' && (
                  <p className="text-xs text-slate-500">
                    Cliquez pour choisir un fichier (max 500 Mo)
                  </p>
                )}
              </div>
              <input
                type="file"
                className="hidden"
                onChange={handleFileSelect}
                accept=".xml,.pmf,.smf"
                disabled={uploading}
              />
            </label>
          </div>

          {file && status === 'idle' && (
            <Button
              onClick={handleUpload}
              disabled={uploading}
              className="w-full bg-blue-600 hover:bg-blue-700"
              size="lg"
            >
              <Upload className="w-5 h-5 mr-2" />
              Déposer le fichier
            </Button>
          )}

          {(status === 'uploading' || status === 'processing') && (
            <div className="space-y-2">
              <Progress value={progress} className="h-3" />
              <p className="text-sm text-center text-slate-600">
                {status === 'uploading' ? 'Envoi du fichier...' : 'Enregistrement...'}
              </p>
            </div>
          )}

          {status === 'complete' && (
            <Alert className="bg-green-50 border-green-200">
              <CheckCircle className="w-5 h-5 text-green-600" />
              <AlertDescription className="text-green-900">
                <p className="font-semibold">Fichier déposé</p>
                <p className="text-sm mt-1">
                  Le fichier est conservé. Aucun dossier patient n'a été créé.
                </p>
              </AlertDescription>
            </Alert>
          )}

          {status === 'error' && (
            <Alert className="bg-red-50 border-red-200">
              <AlertTriangle className="w-5 h-5 text-red-600" />
              <AlertDescription className="text-red-900">
                <p className="font-semibold">Erreur d'import</p>
                <p className="text-sm mt-1">
                  Le fichier n'a pas été déposé. Vous pouvez réessayer.
                </p>
                <Button variant="outline" size="sm" className="mt-2" onClick={() => setStatus('idle')}>
                  Réessayer
                </Button>
              </AlertDescription>
            </Alert>
          )}
        </div>
      </CardContent>
    </Card>
  );
}