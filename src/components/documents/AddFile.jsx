import React, { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText, Loader2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { LOCALE } from '@/i18n/language';
import { uploadPrivateFile } from '@/lib/privateFiles';
import { cn } from '@/lib/utils';
import { FILE_TYPES } from './documentTypes';

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED = ['pdf', 'jpg', 'jpeg', 'png', 'gif', 'webp'];

const sizeOf = (bytes) => {
  const isBig = bytes >= 1024 * 1024;
  return `${new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 }).format(bytes / (isBig ? 1024 * 1024 : 1024))} ${isBig ? 'Mo' : 'Ko'}`;
};

/**
 * Ajoute un fichier au dossier : on le glisse ou on le choisit, le reste est déjà rempli.
 *
 * @param {(isDirty: boolean) => void} onDirtyChange  un fichier est choisi et pas encore ajouté
 * @param {(document: object) => void} onAdded
 */
export default function AddFile({ patientId, onDirtyChange, onAdded, onClose }) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState(null);
  const [isOver, setIsOver] = useState(false);
  const [form, setForm] = useState({ type: 'autre', title: '', description: '', date: format(new Date(), 'yyyy-MM-dd'), tags: '', isConfidential: false });
  const change = (fields) => setForm((now) => ({ ...now, ...fields }));

  const noteDirty = useRef(onDirtyChange);
  noteDirty.current = onDirtyChange;
  useEffect(() => { noteDirty.current(Boolean(file)); }, [file]);

  const choose = (chosen) => {
    if (!chosen) return;
    if (!ACCEPTED.includes(chosen.name.split('.').pop().toLowerCase())) { toast.error('Choisissez un PDF ou une image'); return; }
    if (chosen.size > MAX_FILE_SIZE) { toast.error('Le fichier ne doit pas dépasser 10 Mo'); return; }
    setFile(chosen);
    if (!form.title) change({ title: chosen.name.replace(/\.[^/.]+$/, '') });
  };

  const save = useMutation({
    mutationFn: async () => {
      const file_uri = await uploadPrivateFile(file);
      const user = await base44.auth.me();
      const tags = form.tags.split(',').map((tag) => tag.trim()).filter(Boolean);
      return base44.entities.PatientDocument.create({
        patient_id: patientId, file_uri, file_name: file.name, file_type: file.type, file_size: file.size,
        document_type: form.type, title: form.title.trim() || file.name, description: form.description,
        ...(form.date && { document_date: form.date }), ...(tags.length > 0 && { tags }),
        is_confidential: form.isConfidential, medecin_email: user?.email, source: 'upload',
      });
    },
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ['patientDocuments'] });
      toast.success('Document ajouté');
      onAdded(created);
    },
    onError: (error) => {
      console.error('Ajout du document :', error);
      toast.error("Le document n'a pas été ajouté. Réessayez.");
    },
  });

  return (
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); if (file && !save.isPending) save.mutate(); }}>
      {file ? (
        <div className="flex items-center gap-3 rounded-xl bg-yellow-50 p-3">
          <FileText aria-hidden="true" className="h-6 w-6 shrink-0 text-yellow-700" />
          <p className="min-w-0 flex-1"><span translate="no" className="block break-words font-semibold">{file.name}</span><span className="tabular block text-sm text-muted-foreground">{sizeOf(file.size)}</span></p>
          <Button type="button" size="icon" variant="ghost" aria-label="Retirer le fichier" disabled={save.isPending} onClick={() => setFile(null)}><X /></Button>
        </div>
      ) : (
        <label
          className={cn('flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-8 text-center transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-yellow-50', isOver && 'border-yellow-400 bg-yellow-50')}
          onDragOver={(event) => { event.preventDefault(); setIsOver(true); }} onDragLeave={() => setIsOver(false)}
          onDrop={(event) => { event.preventDefault(); setIsOver(false); choose(event.dataTransfer.files[0]); }}
        >
          <Upload aria-hidden="true" className="h-8 w-8 text-yellow-700" />
          <span className="font-semibold">Choisissez un fichier, ou glissez-le ici</span>
          <span className="text-sm text-muted-foreground">PDF ou image, 10 Mo au plus</span>
          <input type="file" className="sr-only" accept={ACCEPTED.map((end) => `.${end}`).join()} onChange={(event) => { choose(event.target.files[0]); event.target.value = ''; }} />
        </label>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="fichier-titre">Titre</Label><Input id="fichier-titre" value={form.title} onChange={(e) => change({ title: e.target.value })} /></div>
        <div className="space-y-1.5">
          <Label htmlFor="fichier-genre">Type de document</Label>
          <Select value={form.type} onValueChange={(type) => change({ type })}>
            <SelectTrigger id="fichier-genre"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(FILE_TYPES).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5"><Label htmlFor="fichier-date">Date du document</Label><Input id="fichier-date" type="date" value={form.date} onChange={(e) => change({ date: e.target.value })} /></div>
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="fichier-note">Remarque (facultatif)</Label><Textarea id="fichier-note" rows={2} value={form.description} onChange={(e) => change({ description: e.target.value })} /></div>
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="fichier-mots">Mots-clés (facultatif), séparés par une virgule</Label><Input id="fichier-mots" value={form.tags} onChange={(e) => change({ tags: e.target.value })} /></div>
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3"><Checkbox checked={form.isConfidential} onCheckedChange={(on) => change({ isConfidential: on === true })} /> Document confidentiel</label>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>Annuler</Button>
        <Button type="submit" disabled={!file || save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} Ajouter</Button>
      </div>
    </form>
  );
}
