import React, { useState } from 'react';
import { AlertTriangle, CircleCheck, FileDown, Loader2, Send } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { getPatientDisplayName } from '@/components/agenda/agendaUtils';
import { construireMessageSortant, normaliserInami, nouvelIdSortant } from '@/components/ehealth/ehealthBoxUtils';
import { downloadFile } from '@/components/facturation/exportUtils';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { recordPatientAccess } from '@/lib/auditLog';
import { isSimulated } from '@/lib/integrationStatus';
import { plainError } from '@/lib/plainError';
import { uploadPrivateFile } from '@/lib/privateFiles';
import { tr } from '@/i18n/translate';
import { Notice } from '../import/importUi';
import { countConfidential, gatherRecord } from './gatherRecord';
import { toKmehr } from './smf';

const FORMATS = [['pdf', 'PDF', 'À lire ou à imprimer'], ['smf', 'SMF', 'Pour un autre logiciel médical']];

const Tick = ({ checked, onChange, children }) => (
  <Label className="flex min-h-11 cursor-pointer items-center gap-3 font-normal leading-snug"><Checkbox checked={checked} onCheckedChange={(value) => onChange(value === true)} /><span>{children}</span></Label>
);

/** Fichiers du dossier : { name, type, blob }. */
async function makeFiles(record, { formats, isPmf }) {
  const day = new Date().toLocaleDateString('sv-SE');
  const files = [];
  if (formats.includes('pdf')) {
    // Sans la traduction de `@/lib/pdf` : elle toucherait aux notes du médecin. Ici, seuls les libellés sont traduits.
    const [{ jsPDF }, { autoTable }, { dossierPdf }] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('./dossierPdf')]);
    files.push({ name: `dossier-${day}.pdf`, type: 'application/pdf', blob: dossierPdf(record, { jsPDF, autoTable, say: tr }).output('blob') });
  }
  if (formats.includes('smf')) {
    const xml = toKmehr({ ...record, format: isPmf ? 'PMF' : 'SMF' });
    files.push({ name: `dossier-${day}-${isPmf ? 'pmf' : 'smf'}.xml`, type: 'application/xml', blob: new Blob([xml], { type: 'application/xml' }) });
  }
  return files;
}

/** Exporte le dossier d'un patient : sur cet ordinateur, ou vers un confrère par eHealthBox. */
export default function ExportDialog({ patient, onClose }) {
  const [formats, setFormats] = useState(['pdf', 'smf']);
  const [isPmf, setIsPmf] = useState(false);
  const [withConfidential, setWithConfidential] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [recipient, setRecipient] = useState({ nihii: '', name: '', agreed: false });
  const [state, setState] = useState({ step: 'choose' });
  const isSimulation = isSimulated('ehealthBox');
  const name = getPatientDisplayName(patient) || 'ce patient';
  const nihii = normaliserInami(recipient.nihii);
  const canSend = Boolean(nihii && recipient.name.trim() && recipient.agreed);

  const { data: confidential = 0 } = useQuery({
    queryKey: ['confidentialRecords', patient.id],
    queryFn: () => countConfidential(patient.id),
  });
  const toggle = (format) => setFormats((current) => (current.includes(format) ? current.filter((one) => one !== format) : [...current, format]));

  const run = async (destination) => {
    setState({ step: 'working', text: 'Lecture du dossier…' });
    try {
      const record = await gatherRecord(patient.id, { withFiles: formats.includes('smf'), withConfidential, onProgress: (text) => setState({ step: 'working', text }) });
      setState({ step: 'working', text: 'Préparation des fichiers…' });
      const files = await makeFiles(record, { formats, isPmf });
      // Un dossier ne sort pas de l'application sans laisser de trace.
      const isLogged = await recordPatientAccess({
        patientId: patient.id, action: 'EXPORT', resourceType: 'Dossier',
        details: JSON.stringify({ formats: files.map(({ name: file }) => file.split('.').pop()), destination, ...(destination === 'ehealthbox' && { inami: nihii, simule: isSimulation, accord_patient: recipient.agreed }), confidentiels: withConfidential, complet: record.leftOut.length === 0 }),
      });
      if (!isLogged) throw new Error("L'export n'a pas pu être inscrit au journal.");
      if (destination === 'ordinateur') files.forEach((file) => downloadFile([file.blob], file.name, file.type));
      else {
        const attachments = [];
        for (const file of files) {
          // Personne ne reçoit un envoi simulé : une copie du dossier entier n'a pas à rester sur le serveur.
          const address = !isSimulation && { file_url: await uploadPrivateFile(new File([file.blob], file.name, { type: file.type })) };
          attachments.push({ filename: file.name, content_type: file.type, ...address });
        }
        await base44.entities.EHealthBoxMessage.create(construireMessageSortant({
          messageId: nouvelIdSortant(), user: record.doctor, patient: record.patient, destinataire: { nihii, nom: recipient.name.trim() },
          sujet: 'Dossier médical', contenu: 'Dossier médical du patient, à sa demande ou avec son accord.', type: 'REFERRAL', piecesJointes: attachments,
        }));
      }
      setState({ step: 'done', destination, leftOut: record.leftOut, hasRelatives: formats.includes('smf') && record.records.FamilyLink.length > 0 });
    } catch (error) {
      console.error('Export du dossier :', error?.message);
      setState({ step: 'choose', error: `Le dossier n'a pas été exporté. ${plainError(error)}` });
    }
  };

  const isBusy = state.step === 'working';
  const field = (id, label, key, more) => (
    <div className="space-y-2"><Label htmlFor={id}>{label}</Label><Input id={id} value={recipient[key]} onChange={(event) => setRecipient({ ...recipient, [key]: event.target.value })} {...more} /></div>
  );
  return (
    <Dialog open onOpenChange={(isOpen) => { if (!isOpen && !isBusy) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{state.step === 'done' ? (state.destination === 'ordinateur' ? 'Dossier exporté' : isSimulation ? 'Envoi simulé' : 'Dossier envoyé') : 'Exporter le dossier'}</DialogTitle>
          <DialogDescription>{name}</DialogDescription>
        </DialogHeader>

        {state.step === 'choose' && (
          <div className="space-y-4">
            {state.error && <Notice tone="alert" icon={AlertTriangle}>{state.error}</Notice>}
            <div role="group" aria-label="Format" className="grid gap-2 sm:grid-cols-2">
              {FORMATS.map(([key, label, use]) => (
                <button
                  key={key} type="button" aria-pressed={formats.includes(key)} onClick={() => toggle(key)}
                  className="flex min-h-16 items-center gap-3 rounded-3xl border-2 border-transparent bg-secondary px-5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary aria-pressed:bg-card"
                >
                  <span className="min-w-0 flex-1"><span className="block text-lg font-semibold">{label}</span><span className="block text-sm text-muted-foreground">{use}</span></span>
                  <CircleCheck className={formats.includes(key) ? 'h-6 w-6 shrink-0' : 'invisible h-6 w-6 shrink-0'} />
                </button>
              ))}
            </div>
            <div>
              {formats.includes('smf') && <Tick checked={isPmf} onChange={setIsPmf}>Le destinataire demande un PMF (même contenu, pour un patient qui change de médecin)</Tick>}
              {confidential > 0 && <Tick checked={withConfidential} onChange={setWithConfidential}>{confidential > 1 ? `Joindre aussi les ${confidential} éléments marqués confidentiels` : "Joindre aussi l'élément marqué confidentiel"}</Tick>}
            </div>
            {isSending ? (
              <div className="space-y-4 rounded-3xl bg-secondary px-5 py-4">
                {isSimulation && <p className="text-sm">L&apos;eHealthBox n&apos;est pas encore reliée : l&apos;envoi est <strong>simulé</strong>. Le message est préparé dans votre messagerie, mais personne ne le reçoit.</p>}
                <div className="grid gap-4 sm:grid-cols-2">
                  {field('export-inami', 'Numéro INAMI du destinataire', 'nihii', { inputMode: 'numeric', className: 'bg-background', 'aria-invalid': Boolean(recipient.nihii) && !nihii })}
                  {field('export-nom', 'Son nom', 'name', { className: 'bg-background' })}
                </div>
                <Tick checked={recipient.agreed} onChange={(agreed) => setRecipient({ ...recipient, agreed })}>Le patient est d&apos;accord avec cet envoi</Tick>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setIsSending(false)}>Retour</Button>
                  <Button disabled={!canSend || !formats.length} onClick={() => run('ehealthbox')}><Send /> {isSimulation ? 'Préparer (envoi simulé)' : 'Envoyer'}</Button>
                </DialogFooter>
              </div>
            ) : (
              <>
              <p className="text-sm text-muted-foreground">Pour remettre le dossier à un autre soignant, il faut l&apos;accord du patient.</p>
              <DialogFooter>
                <Button variant="outline" size="lg" disabled={!formats.length} onClick={() => setIsSending(true)}><Send /> Envoyer par eHealthBox</Button>
                <Button size="lg" disabled={!formats.length} onClick={() => run('ordinateur')}><FileDown /> Enregistrer ici</Button>
              </DialogFooter>
              </>
            )}
          </div>
        )}

        {isBusy && <p className="flex items-center gap-3 py-8 font-medium" aria-live="polite"><Loader2 className="h-5 w-5 animate-spin" /> {state.text}</p>}

        {state.step === 'done' && (
          <div className="space-y-4">
            <Notice icon={CircleCheck}>
              {state.destination === 'ordinateur' ? 'Les fichiers sont dans vos téléchargements. Ils ne sont pas protégés par un mot de passe : effacez-les après les avoir remis.'
                : isSimulation ? 'Le message est dans « Messagerie », avec les envois simulés. Remettez le dossier au destinataire par un autre moyen.' : 'Le message est parti.'}
            </Notice>
            <Notice icon={state.leftOut.length ? AlertTriangle : undefined}>
              <p className="font-medium">Ce qui n&apos;y est pas</p>
              <ul>{state.leftOut.map((entry) => <li key={entry}>{entry}</li>)}<li>vos notes et fichiers privés, les SumEHR, les demandes d&apos;imagerie, les factures et les rendez-vous</li></ul>
              {state.hasRelatives && <p className="mt-2">Le SMF donne aussi le nom et le téléphone des proches notés dans la fiche.</p>}
            </Notice>
            <DialogFooter><Button size="lg" onClick={onClose}>Terminer</Button></DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
