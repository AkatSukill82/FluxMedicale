import React, { useState, useRef, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Camera, X, Plus, FileText, Loader2, Trash2, ScanLine, Sparkles } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { AiContentNotice, aiMention } from '@/components/ai/AiGate';
import { askAiAboutFile, IN_LANGUAGE, isAiRefusal } from '@/lib/ai';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { uploadPrivateFile } from '@/lib/privateFiles';
import { plainError } from '@/lib/plainError';

function CameraCapture({ onCapture, onClose }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [cameraError, setCameraError] = useState('');

  useEffect(() => {
    let cancelled = false;
    let stream = null;
    const stop = () => stream?.getTracks().forEach(t => t.stop());

    const startCamera = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('non disponible');
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }
        });
        // Fermé pendant la demande d'autorisation : ne pas laisser la caméra allumée
        if (cancelled) return stop();
        if (videoRef.current) videoRef.current.srcObject = stream;
      } catch {
        if (!cancelled) setCameraError('Caméra inaccessible : vérifiez l\'autorisation du navigateur, ou importez une image.');
      }
    };

    startCamera();
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  const capture = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    if (!video.videoWidth) {
      toast.error('La caméra n\'est pas encore prête');
      return;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    onCapture(dataUrl);
  };

  return (
    <div className="space-y-4">
      {cameraError && <p className="text-sm text-red-600">{cameraError}</p>}
      <div className="relative bg-black rounded-lg overflow-hidden aspect-[4/3]">
        <video ref={videoRef} autoPlay playsInline className="w-full h-full object-contain" />
        {/* Overlay guide */}
        <div className="absolute inset-4 border-2 border-white/40 border-dashed rounded-lg pointer-events-none" />
        <canvas ref={canvasRef} className="hidden" />
      </div>
      <div className="flex justify-center gap-3">
        <Button variant="outline" onClick={onClose}>
          <X className="w-4 h-4 mr-2" /> Annuler
        </Button>
        <Button onClick={capture} disabled={!!cameraError} className="bg-blue-600 hover:bg-blue-700" size="lg">
          <Camera className="w-5 h-5 mr-2" /> Capturer
        </Button>
      </div>
    </div>
  );
}

function PagePreview({ pages, onRemove }) {
  if (pages.length === 0) return null;
  return (
    <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
      {pages.map((page, idx) => (
        <div key={idx} className="relative border rounded-2xl overflow-hidden aspect-[3/4]">
          <img src={page} alt={`Page ${idx + 1}`} className="w-full h-full object-cover" />
          <Badge className="absolute top-1 left-1 text-xs">{idx + 1}</Badge>
          <button
            onClick={() => onRemove(idx)}
            aria-label={`Retirer la page ${idx + 1}`}
            className="absolute top-1 right-1 flex h-11 w-11 items-center justify-center bg-red-600 text-white rounded-full"
          >
            <Trash2 className="w-5 h-5" />
          </button>
        </div>
      ))}
    </div>
  );
}

const readAsDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});

const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('Image illisible'));
  img.src = src;
});

export default function DocumentScanner({ isOpen, onClose, patient, onSaved }) {
  const queryClient = useQueryClient();
  const { features } = useCabinetFeatures();
  const [pages, setPages] = useState([]);
  const [showCamera, setShowCamera] = useState(false);
  const [title, setTitle] = useState('');
  const [documentType, setDocumentType] = useState('autre');
  const [description, setDescription] = useState('');
  const [aiSummary, setAiSummary] = useState('');
  const [isReading, setIsReading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const fileInputRef = useRef(null);

  const handleCapture = (dataUrl) => {
    setPages(prev => [...prev, dataUrl]);
    setShowCamera(false);
  };

  const handleFileUpload = async (e) => {
    const files = Array.from(e.target.files);
    e.target.value = '';
    // Lire puis vérifier chaque image, en conservant l'ordre des pages
    const results = await Promise.allSettled(files.map(async file => {
      const dataUrl = await readAsDataUrl(file);
      await loadImage(dataUrl);
      return dataUrl;
    }));
    const valid = results.filter(r => r.status === 'fulfilled').map(r => r.value);
    if (valid.length < results.length) toast.error('Certaines images sont illisibles et ont été ignorées');
    setPages(prev => [...prev, ...valid]);
  };

  const removePage = (idx) => {
    setPages(prev => prev.filter((_, i) => i !== idx));
  };

  const dataUrlToBlob = (dataUrl) => {
    const [header, base64] = dataUrl.split(',');
    const mime = header.match(/:(.*?);/)[1];
    const binary = atob(base64);
    const array = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) array[i] = binary.charCodeAt(i);
    return new Blob([array], { type: mime });
  };

  const handleProcess = async () => {
    if (pages.length === 0) return toast.error('Aucune page capturée');
    if (!title.trim()) return toast.error('Veuillez saisir un titre');

    setProcessing(true);
    try {
      await processPages();
    } catch (error) {
      toast.error("Le document n'a pas été enregistré", { description: plainError(error) });
    } finally {
      setProcessing(false);
    }
  };

  const readWithAi = async () => {
    setIsReading(true);
    try {
      const files = pages.map((page, i) => {
        const blob = dataUrlToBlob(page);
        const extension = blob.type.split('/')[1] || 'jpg';
        return new File([blob], `scan_page_${i + 1}.${extension}`, { type: blob.type });
      });
      const answer = await askAiAboutFile({
        purpose: 'lecture de document scanné',
        patient,
        files,
        prompt: `Voici les pages d'un document médical scanné. Résume en deux ou trois phrases, ${IN_LANGUAGE}, ce qui y est écrit.
Reprends les valeurs et les noms de médicaments exactement comme ils sont écrits.
N'ajoute aucune interprétation, aucun diagnostic et aucun conseil qui ne figure pas dans le document.
Si une partie est illisible, dis-le. N'écris ni le nom, ni l'adresse, ni le numéro national du patient.`,
        schema: { type: 'object', properties: { summary: { type: 'string' } }, required: ['summary'] }
      });
      if (!answer?.summary?.trim()) throw new Error('réponse vide');
      setAiSummary(answer.summary.trim());
    } catch (error) {
      toast.error(isAiRefusal(error)
        ? error.message
        : "L'IA n'a pas pu lire le document. Vous pouvez l'enregistrer sans résumé.");
    } finally {
      setIsReading(false);
    }
  };

  const processPages = async () => {
    const { jsPDF } = await import('@/lib/pdf');
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    for (let i = 0; i < pages.length; i++) {
      if (i > 0) doc.addPage();
      const img = await loadImage(pages[i]);
      const pageW = 210;
      const pageH = 297;
      const ratio = Math.min(pageW / img.width, pageH / img.height);
      const w = img.width * ratio;
      const h = img.height * ratio;
      const x = (pageW - w) / 2;
      const y = (pageH - h) / 2;
      // Passer par un canvas : le PDF n'accepte pas tous les formats (WebP, HEIC…)
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      doc.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', x, y, w, h);
    }

    const pdfBlob = doc.output('blob');
    const pdfFile = new File([pdfBlob], `${title.trim().replace(/\s+/g, '_')}.pdf`, { type: 'application/pdf' });
    const file_uri = await uploadPrivateFile(pdfFile);

    const user = await base44.auth.me();

    await base44.entities.PatientDocument.create({
      patient_id: patient.id,
      file_uri,
      file_name: `${title.trim()}.pdf`,
      file_type: 'application/pdf',
      file_size: pdfFile.size,
      medecin_email: user?.email,
      document_type: documentType,
      title: title.trim(),
      description: description.trim() || `Document scanné - ${pages.length} page(s)`,
      document_date: format(new Date(), 'yyyy-MM-dd'),
      source: 'scan',
      tags: ['scanné']
    });

    toast.success(`Document scanné et enregistré (${pages.length} page(s))`);
    queryClient.invalidateQueries({ queryKey: ['patientDocuments'] });
    setPages([]);
    setTitle('');
    setDocumentType('autre');
    setDescription('');
    setAiSummary('');
    onSaved?.();
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(v) => !v && !processing && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanLine className="w-5 h-5 text-blue-600" />
            Scanner un document
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-5">
          {/* Camera ou aperçu */}
          {showCamera ? (
            <CameraCapture
              onCapture={handleCapture}
              onClose={() => setShowCamera(false)}
            />
          ) : (
            <>
              {/* Pages scannées */}
              <PagePreview pages={pages} onRemove={removePage} />

              {/* Actions d'ajout de pages */}
              <div className="flex flex-wrap gap-3">
                <Button variant="outline" onClick={() => setShowCamera(true)}>
                  <Camera className="w-4 h-4 mr-2" /> Prendre une photo
                </Button>
                <Button variant="outline" onClick={() => fileInputRef.current?.click()}>
                  <Plus className="w-4 h-4 mr-2" /> Importer image
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple

                  className="hidden"
                  onChange={handleFileUpload}
                />
                {pages.length > 0 && (
                  <Badge variant="secondary" className="self-center">
                    {pages.length} page{pages.length > 1 ? 's' : ''}
                  </Badge>
                )}
              </div>

              {/* Métadonnées */}
              {pages.length > 0 && (
                <div className="space-y-4 border-t pt-4">
                  <div>
                    <Label>Titre du document *</Label>
                    <Input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Ex: Résultat prise de sang du 12/03"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label>Type de document</Label>
                    <Select value={documentType} onValueChange={setDocumentType}>
                      <SelectTrigger className="mt-1">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="resultat_labo">Résultat labo</SelectItem>
                        <SelectItem value="radiographie">Radiographie</SelectItem>
                        <SelectItem value="scanner">Scanner</SelectItem>
                        <SelectItem value="irm">IRM</SelectItem>
                        <SelectItem value="echographie">Échographie</SelectItem>
                        <SelectItem value="ecg">ECG</SelectItem>
                        <SelectItem value="compte_rendu">Compte rendu</SelectItem>
                        <SelectItem value="ordonnance">Ordonnance</SelectItem>
                        <SelectItem value="courrier">Courrier</SelectItem>
                        <SelectItem value="certificat">Certificat</SelectItem>
                        <SelectItem value="facture">Facture</SelectItem>
                        <SelectItem value="autre">Autre</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="scan-description">Description (facultative)</Label>
                    <Textarea
                      id="scan-description"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={3}
                      className="mt-1"
                    />
                  </div>
                  {features.ai_media_enabled && !aiSummary && (
                    <div className="space-y-2">
                      <Button variant="outline" onClick={readWithAi} disabled={isReading || processing}>
                        {isReading ? <Loader2 className="animate-spin" /> : <Sparkles />}
                        {isReading ? 'Lecture en cours...' : 'Proposer un résumé par IA'}
                      </Button>
                      <p className="text-sm text-muted-foreground">
                        Les pages partent telles quelles, identité du patient comprise.
                      </p>
                    </div>
                  )}
                  {aiSummary && (
                    <div className="space-y-3">
                      <AiContentNotice />
                      <p className="whitespace-pre-line text-sm">{aiSummary}</p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          onClick={() => {
                            setDescription([description.trim(), aiSummary, aiMention()].filter(Boolean).join('\n'));
                            setAiSummary('');
                          }}
                        >
                          Reprendre dans la description
                        </Button>
                        <Button variant="ghost" onClick={() => setAiSummary('')}>Ne pas reprendre</Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Processing state */}
              {processing && (
                <div className="flex items-center gap-3 p-4 bg-blue-50 border border-blue-200 rounded-lg">
                  <Loader2 className="w-5 h-5 text-blue-600 animate-spin" />
                  <p className="font-medium text-blue-900">Enregistrement en cours...</p>
                </div>
              )}

              {/* Submit */}
              {pages.length > 0 && !processing && (
                <Button
                  onClick={handleProcess}
                  className="w-full bg-blue-600 hover:bg-blue-700"
                  size="lg"
                >
                  <FileText className="w-5 h-5 mr-2" />
                  Enregistrer au dossier ({pages.length} page{pages.length > 1 ? 's' : ''})
                </Button>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}