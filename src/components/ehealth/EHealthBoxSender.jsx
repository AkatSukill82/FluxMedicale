import React, { useRef, useState } from 'react';
import { AlertTriangle, CircleCheck, FileText, Loader2, Send } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { recordPatientAccess } from '@/lib/auditLog';
import { isSimulated } from '@/lib/integrationStatus';
import { plainError } from '@/lib/plainError';
import { uploadPrivateFile } from '@/lib/privateFiles';
import { getPatientDisplayName } from '../agenda/agendaUtils';
import { Notice } from '../import/importUi';
import { construireMessageSortant, normaliserInami, nouvelIdSortant } from './ehealthBoxUtils';

/** Un nom de fichier que chaque ordinateur accepte. */
const fileName = (title) => `${title.replace(/[^\p{L}\p{N}_-]+/gu, ' ').trim().slice(0, 80) || 'document'}.pdf`;

/**
 * Envoie une lettre ou un document à un confrère par eHealthBox, avec son PDF en pièce jointe.
 *
 * @param {string} title
 * @param {string} [documentId]  fiche du document, s'il est déjà dans le dossier
 * @param {boolean} [isReferral]
 * @param {string} [warning]  à relire avant l'envoi
 * @param {() => Promise<object>} makePdf  rend le document jsPDF à joindre
 * @param {(recipient: { nihii: string, name: string }, isSimulation: boolean) => Promise} [onSent]
 */
export default function EHealthBoxSender({ title, documentId, isReferral, warning, patient, makePdf, onSent, onClose }) {
  const [recipient, setRecipient] = useState({ nihii: '', name: '', message: '', agreed: false, urgent: false });
  const [state, setState] = useState({ step: 'choose' });
  const pdf = useRef(null);
  // Un nouvel essai après une coupure reprend le même message au lieu d'en créer un second.
  const attempt = useRef({ id: nouvelIdSortant() }).current;
  const isSimulation = isSimulated('ehealthBox');
  const nihii = normaliserInami(recipient.nihii);
  const name = recipient.name.trim();
  const isBusy = state.step === 'working';

  const readPdf = async () => { pdf.current ||= (await makePdf()).output('blob'); return pdf.current; };

  const look = async () => {
    // Ouverte pendant le clic : sinon le navigateur bloque la fenêtre.
    const view = window.open('', '_blank');
    try {
      const url = URL.createObjectURL(await readPdf());
      if (view) view.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
    } catch (error) {
      view?.close();
      setState({ step: 'choose', error: `Le PDF n'a pas pu être créé. ${plainError(error)}` });
    }
  };

  const send = async () => {
    setState({ step: 'working' });
    try {
      const file = new File([await readPdf()], fileName(title), { type: 'application/pdf' });
      // Un document ne sort pas de l'application sans laisser de trace.
      const isLogged = attempt.isLogged || await recordPatientAccess({
        patientId: patient.id, action: 'EXPORT', resourceType: 'Document', resourceId: documentId,
        details: JSON.stringify({ destination: 'ehealthbox', inami: nihii, simule: isSimulation, accord_patient: recipient.agreed }),
      });
      if (!isLogged) throw new Error("L'envoi n'a pas pu être inscrit au journal.");
      attempt.isLogged = true;
      if (!attempt.message) {
        // Personne ne reçoit un envoi simulé : le PDF n'a pas à rester sur le serveur, le document est déjà dans l'app.
        attempt.address ||= isSimulation ? {} : { file_url: await uploadPrivateFile(file) };
        const user = await base44.auth.me();
        attempt.message = await base44.entities.EHealthBoxMessage.create(construireMessageSortant({
          messageId: attempt.id, user, patient, destinataire: { nihii, nom: name }, sujet: title, contenu: recipient.message,
          type: isReferral ? 'REFERRAL' : 'OTHER', priorite: recipient.urgent ? 'URGENT' : 'NORMAL',
          piecesJointes: [{ filename: file.name, content_type: file.type, ...attempt.address }],
        }));
      }
      await onSent?.({ nihii, name }, isSimulation);
      await base44.entities.TimelineEvent.create({
        patient_id: patient.id, event_type: 'DOCUMENT', event_date: new Date().toISOString(), source: 'FluxMed', source_id: documentId, provider: attempt.message.created_by,
        title: isSimulation ? 'Envoi eHealthBox simulé (non transmis)' : 'Document envoyé via eHealthBox', description: `${title} - destinataire : ${name} (INAMI ${nihii})`,
      });
      setState({ step: 'done' });
    } catch (error) {
      console.error('Envoi eHealthBox :', error?.message);
      setState({ step: 'choose', error: `Le message n'a pas été enregistré. ${plainError(error)}` });
    }
  };

  const field = (id, label, key, more) => (
    <div className="space-y-2"><Label htmlFor={id}>{label}</Label><Input id={id} value={recipient[key]} onChange={(event) => setRecipient({ ...recipient, [key]: event.target.value })} {...more} /></div>
  );
  const tick = (key, label) => (
    <Label className="flex min-h-11 cursor-pointer items-center gap-3 font-normal leading-snug"><Checkbox checked={recipient[key]} onCheckedChange={(value) => setRecipient({ ...recipient, [key]: value === true })} /><span>{label}</span></Label>
  );
  return (
    <Dialog open onOpenChange={(isOpen) => { if (!isOpen && !isBusy) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{state.step === 'done' ? (isSimulation ? 'Envoi simulé' : 'Document envoyé') : 'Envoyer par eHealthBox'}</DialogTitle>
          <DialogDescription>{getPatientDisplayName(patient) || 'Patient sans nom'}</DialogDescription>
        </DialogHeader>
        {state.step === 'done' ? (
          <div className="space-y-4">
            <Notice icon={CircleCheck}>{isSimulation ? 'Le message est dans « Messagerie », avec les envois simulés. Personne ne le reçoit : remettez le document par un autre moyen.' : 'Le message est parti, avec son PDF.'}</Notice>
            <DialogFooter><Button size="lg" onClick={onClose}>Terminer</Button></DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            {state.error && <Notice tone="alert" icon={AlertTriangle}>{state.error}</Notice>}
            {isSimulation && <p className="text-sm">L&apos;eHealthBox n&apos;est pas encore reliée : l&apos;envoi est <strong>simulé</strong>. Le message est préparé dans votre messagerie, mais personne ne le reçoit.</p>}
            {warning && <Notice tone="alert" icon={AlertTriangle}>{warning}</Notice>}
            <div className="flex items-center gap-3 rounded-2xl bg-secondary px-4 py-2">
              <FileText className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span translate="no" className="min-w-0 flex-1 break-words font-medium">{fileName(title)}</span>
              <Button type="button" variant="outline" size="sm" className="bg-background" onClick={look}>Relire</Button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {field('envoi-inami', 'Numéro INAMI du destinataire', 'nihii', { inputMode: 'numeric', 'aria-invalid': Boolean(recipient.nihii) && !nihii })}
              {field('envoi-nom', 'Son nom', 'name')}
            </div>
            <div className="space-y-2">
              <Label htmlFor="envoi-message">Un mot avec le document (facultatif)</Label>
              <Textarea id="envoi-message" rows={2} value={recipient.message} onChange={(event) => setRecipient({ ...recipient, message: event.target.value })} />
            </div>
            <div>
              {tick('urgent', 'Urgent')}
              {tick('agreed', "Le patient est d'accord avec cet envoi")}
            </div>
            <DialogFooter>
              <Button variant="outline" disabled={isBusy} onClick={onClose}>Annuler</Button>
              <Button disabled={isBusy || !nihii || !name || !recipient.agreed} onClick={send}>
                {isBusy ? <Loader2 className="animate-spin" /> : <Send />} {isSimulation ? 'Préparer (envoi simulé)' : 'Envoyer'}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
