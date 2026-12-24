import React, { useState, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  Camera,
  Upload,
  Image as ImageIcon,
  X,
  Loader2,
  Trash2,
  Sparkles
} from 'lucide-react';
import { toast } from 'sonner';
import { AiContentNotice, aiMention } from '@/components/ai/AiGate';
import { askAiAboutFile, IN_LANGUAGE, isAiRefusal } from '@/lib/ai';
import { recordPatientAccess } from '@/lib/auditLog';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { fileUrlOf, uploadPrivateFile } from '@/lib/privateFiles';
import PrivateImage from '../documents/PrivateImage';
import { fileOf } from '../documents/fileAddress';

/**
 * Photos de la consultation. `images` : tableau de
 * { id, url, name, type, size, uploaded_at, description, body_location }.
 * `url` est l'identifiant privé du fichier (ou une adresse https pour une ancienne
 * photo) : il se lit avec fileOf(url), jamais directement dans une balise.
 *
 * `onChange` reçoit une fonction, comme un setState : une légende écrite pendant l'envoi
 * d'une photo était sinon effacée à son arrivée. `isUploading` est tenu par le parent, qui
 * n'enregistre pas la consultation avant la fin de l'envoi.
 */
export default function ImageAttachments({ images = [], onChange, isUploading, onUploadingChange, patient }) {
  const [previewId, setPreviewId] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [proposal, setProposal] = useState(null); // { imageId, text }
  const { features } = useCabinetFeatures();
  const patientId = patient?.id;
  const previewImage = images.find(img => img.id === previewId);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  const handleFileUpload = async (input) => {
    const files = Array.from(input.files || []);
    // Vidé tout de suite : sans cela, choisir deux fois le même fichier ne fait rien.
    input.value = '';
    if (files.length === 0) return;
    
    onUploadingChange(true);
    const newImages = [];

    try {
      for (const file of files) {
        if (!file.type.startsWith('image/')) {
          toast.error(`${file.name} n'est pas une image`);
          continue;
        }

        if (file.size > 10 * 1024 * 1024) {
          toast.error(`${file.name} est trop volumineux (10 Mo au plus)`);
          continue;
        }

        newImages.push({
          id: `img-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          url: await uploadPrivateFile(file),
          name: file.name,
          type: file.type,
          size: file.size,
          uploaded_at: new Date().toISOString(),
          description: '',
          body_location: ''
        });
      }
    } catch (error) {
      console.error('Ajout des photos :', error);
      toast.error("Une photo n'a pas été ajoutée. Réessayez.");
    } finally {
      // Les photos déjà déposées avant une erreur sont gardées
      if (newImages.length > 0) onChange((current) => [...current, ...newImages]);
      onUploadingChange(false);
    }
  };

  const handleRemoveImage = (imageId) => {
    onChange((current) => current.filter(img => img.id !== imageId));
  };

  const handleUpdateImage = (imageId, updates) => {
    onChange((current) => current.map(img => 
      img.id === imageId ? { ...img, ...updates } : img
    ));
  };

  const openPreview = (image) => {
    setPreviewId(image.id);
    recordPatientAccess({ patientId, action: 'VIEW', resourceType: 'ConsultationPhoto' });
  };

  const describeImage = async (image) => {
    setIsAnalyzing(true);
    setProposal(null);
    try {
      const answer = await askAiAboutFile({
        purpose: 'description de photo',
        patient,
        fileUrls: [await fileUrlOf(fileOf(image.url))],
        prompt: `Décris ${IN_LANGUAGE}, en deux ou trois phrases, ce qui est visible sur cette photo médicale : couleur, forme, aspect, zone du corps si elle est reconnaissable.
Ne donne aucun diagnostic, aucune hypothèse, aucun conseil et aucune mesure. Si la photo est floue ou illisible, dis-le.`,
        schema: { type: 'object', properties: { description: { type: 'string' } }, required: ['description'] }
      });
      const text = answer?.description?.trim();
      if (!text) throw new Error('réponse vide');
      setProposal({ imageId: image.id, text });
    } catch (error) {
      toast.error(isAiRefusal(error)
        ? error.message
        : "L'IA n'a pas pu décrire la photo. Rien n'a été rempli.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Zone d'upload */}
      <Card className="border-dashed border-2 hover:border-blue-300 transition-colors">
        <CardContent className="p-4">
          <div className="flex flex-wrap items-center justify-center gap-3">
            {/* Upload fichier */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => handleFileUpload(e.target)}
            />
            <Button
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="gap-2"
            >
              <Upload className="w-4 h-4" />
              Importer
            </Button>

            {/* Capture caméra */}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFileUpload(e.target)}
            />
            <Button
              variant="outline"
              onClick={() => cameraInputRef.current?.click()}
              disabled={isUploading}
              className="gap-2"
            >
              <Camera className="w-4 h-4" />
              Photo
            </Button>

            {isUploading && (
              <Badge variant="secondary" className="gap-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                Ajout en cours
              </Badge>
            )}
          </div>
          <p className="text-sm text-center text-muted-foreground mt-2">
            Importez des images ou prenez une photo (dermatologie, plaies, etc.)
          </p>
        </CardContent>
      </Card>

      {/* Grille d'images */}
      {images.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {images.map(image => (
            <Card key={image.id} className="overflow-hidden relative">
              <button
                type="button"
                className="block w-full aspect-square bg-slate-100"
                onClick={() => openPreview(image)}
                aria-label={`Agrandir ${image.name}`}
              >
                <PrivateImage file={fileOf(image.url)} alt={image.name} className="w-full h-full object-cover" />
              </button>
              <CardContent className="p-2">
                <Input
                  placeholder="Description..."
                  aria-label={`Description de ${image.name}`}
                  value={image.description || ''}
                  onChange={(e) => handleUpdateImage(image.id, { description: e.target.value })}
                />
              </CardContent>
              <Button
                variant="destructive"
                size="icon"
                className="absolute top-2 right-2"
                aria-label={`Retirer ${image.name}`}
                onClick={() => handleRemoveImage(image.id)}
              >
                <X />
              </Button>
            </Card>
          ))}
        </div>
      )}

      {/* Modal de prévisualisation */}
      {previewImage && (
        <Dialog open onOpenChange={() => setPreviewId(null)}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ImageIcon className="w-5 h-5" />
                {previewImage.name}
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4">
              <PrivateImage
                file={fileOf(previewImage.url)}
                alt={previewImage.name}
                className="w-full min-h-48 max-h-[50vh] rounded-2xl bg-slate-100 object-contain"
              />

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="photo-description">Description</Label>
                  <Textarea
                    id="photo-description"
                    value={previewImage.description || ''}
                    onChange={(e) => handleUpdateImage(previewImage.id, { description: e.target.value })}
                    placeholder="Décrivez la lésion, plaie, etc."
                    rows={2}
                  />
                </div>
                <div>
                  <Label htmlFor="photo-localisation">Localisation</Label>
                  <Input
                    id="photo-localisation"
                    value={previewImage.body_location || ''}
                    onChange={(e) => handleUpdateImage(previewImage.id, { body_location: e.target.value })}
                    placeholder="Ex: Avant-bras droit, face dorsale"
                  />
                </div>
              </div>

              {features.ai_media_enabled && (
                <div className="space-y-2">
                  <Button onClick={() => describeImage(previewImage)} disabled={isAnalyzing} variant="outline">
                    {isAnalyzing ? <Loader2 className="animate-spin" /> : <Sparkles />}
                    Proposer une description par IA
                  </Button>
                  <p className="text-sm text-muted-foreground">
                    La photo part telle quelle chez le fournisseur d&apos;IA.
                  </p>
                </div>
              )}

              {proposal?.imageId === previewImage.id && (
                <div className="space-y-3">
                  <AiContentNotice />
                  <p className="whitespace-pre-line text-sm">{proposal.text}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      onClick={() => {
                        handleUpdateImage(previewImage.id, {
                          description: [previewImage.description, proposal.text, aiMention()].filter(Boolean).join('\n')
                        });
                        setProposal(null);
                      }}
                    >
                      Reprendre cette description
                    </Button>
                    <Button variant="ghost" onClick={() => setProposal(null)}>Ne pas reprendre</Button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap justify-between gap-3">
                <Button variant="outline" onClick={() => handleRemoveImage(previewImage.id)}>
                  <Trash2 />
                  Retirer
                </Button>
                <Button onClick={() => setPreviewId(null)}>
                  Fermer
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}