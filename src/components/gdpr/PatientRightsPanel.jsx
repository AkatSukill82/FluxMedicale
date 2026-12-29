import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { recordAudit, recordPatientAccess } from '@/lib/auditLog';
import { usePermissions, PERMISSIONS } from '@/components/auth/RBACGuard';
import { getPatientDisplayName } from '@/components/agenda/agendaUtils';
import { downloadTextFile } from '@/components/facturation/exportUtils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertTriangle, Download, Loader2, Plus, Printer, Scale } from 'lucide-react';
import { toast } from 'sonner';
import { paperName } from '@/lib/names';
import { fetchAll } from './fetchAll';
import { printDoc } from './printDoc';
import { collectPatientData, toHtml, toJson } from './patientExport';
import { REQUEST_TYPES, dueDate, showDate, today } from './rightsRequests';
import RightsRequestItem from './RightsRequestItem';

function NewRequestDialog({ patient, user, onClose }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    request_type: '',
    received_at: today(),
    requested_by: getPatientDisplayName(patient),
    details: '',
  });
  const set = (field) => (value) => setForm((f) => ({ ...f, [field]: value }));
  const due = form.request_type && dueDate(form.request_type, form.received_at);
  const valid = due && form.received_at <= today();

  const create = useMutation({
    mutationFn: async () => {
      const request = await base44.entities.PatientRightsRequest.create({
        ...form,
        requested_by: form.requested_by.trim(),
        details: form.details.trim(),
        patient_id: patient.id,
        due_at: due,
        identity_checked: false,
        status: 'RECUE',
        // Sans responsable, seul l'administrateur peut répondre : c'est le cas
        // d'une demande encodée par le secrétariat.
        ...(['admin', 'editor'].includes(user.role) && { assigned_to: user.email }),
      });
      await recordAudit({
        action: 'DEMANDE_PATIENT_RECUE',
        target_entity: 'PatientRightsRequest',
        target_id: request.id,
        patient_id: patient.id,
        access_action: 'CREATE',
        resource_type: 'Demande du patient',
        details: JSON.stringify({ type: form.request_type }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patientRightsRequests'] });
      toast.success(`Demande enregistrée, réponse attendue le ${showDate(due)}`);
      onClose();
    },
    onError: (error) => {
      console.error('Demande du patient :', error);
      toast.error("La demande n'a pas été enregistrée");
    },
  });

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !create.isPending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nouvelle demande du patient</DialogTitle>
          <DialogDescription>Le délai de réponse part de la date de réception.</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="request-type">Que demande le patient ?</Label>
            <Select value={form.request_type} onValueChange={set('request_type')}>
              <SelectTrigger id="request-type"><SelectValue placeholder="Choisir" /></SelectTrigger>
              <SelectContent>
                {Object.entries(REQUEST_TYPES).map(([key, { label }]) => (
                  <SelectItem key={key} value={key}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="request-received">Reçue le</Label>
            <Input
              id="request-received"
              type="date"
              max={today()}
              value={form.received_at}
              onChange={(e) => set('received_at')(e.target.value)}
            />
            {due && <p className="text-sm">Réponse attendue au plus tard le <strong>{showDate(due)}</strong>.</p>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="request-by">Demandeur (patient ou représentant)</Label>
            <Input id="request-by" value={form.requested_by} onChange={(e) => set('requested_by')(e.target.value)} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="request-details">Précisions</Label>
            <Textarea id="request-details" rows={3} value={form.details} onChange={(e) => set('details')(e.target.value)} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={create.isPending}>Annuler</Button>
          <Button onClick={() => create.mutate()} disabled={!valid || create.isPending}>
            {create.isPending && <Loader2 className="animate-spin" />}
            Enregistrer la demande
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Mentions « traitement limité » et oppositions du dossier, avec de quoi les lever. */
function Restrictions({ patient, canLift }) {
  const queryClient = useQueryClient();
  const objections = patient.objections || [];

  const lift = useMutation({
    mutationFn: async ({ changes, action }) => {
      await base44.entities.Patient.update(patient.id, changes);
      await recordAudit({
        action,
        target_entity: 'Patient',
        target_id: patient.id,
        patient_id: patient.id,
        access_action: 'UPDATE',
        resource_type: 'Droits du patient',
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patient', patient.id] });
      toast.success('Dossier mis à jour');
    },
    onError: (error) => {
      console.error('Limitation ou opposition :', error);
      toast.error("Le dossier n'a pas été modifié");
    },
  });

  if (!patient.processing_restricted && !objections.length) return null;

  return (
    <div className="space-y-3 rounded-2xl bg-amber-50 p-4 text-amber-900">
      {patient.processing_restricted && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            Traitement limité à la demande du patient
          </p>
          {canLift && (
            <Button
              variant="outline"
              disabled={lift.isPending}
              onClick={() => lift.mutate({ changes: { processing_restricted: false }, action: 'LIMITATION_LEVEE' })}
            >
              Lever la limitation
            </Button>
          )}
        </div>
      )}
      {objections.map((objection, index) => (
        <div key={`${objection.date}-${index}`} className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 break-words">
            Opposition du {showDate(objection.date)} : {objection.subject}
          </p>
          {canLift && (
            <Button
              variant="outline"
              disabled={lift.isPending}
              onClick={() => lift.mutate({
                changes: { objections: objections.filter((_, i) => i !== index) },
                action: 'OPPOSITION_LEVEE',
              })}
            >
              Retirer
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}

/** Demandes du patient sur ses données, et copie de son dossier. */
export default function PatientRightsPanel({ patient }) {
  const [creating, setCreating] = useState(false);

  const { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  const canExport = usePermissions(user).hasPermission(PERMISSIONS.EXPORT_DATA);
  const isAdmin = user?.role === 'admin';
  const canLift = isAdmin || (user && (patient.created_by_id === user.id || patient.created_by === user.email));

  const { data, isError } = useQuery({
    queryKey: ['patientRightsRequests', patient.id],
    queryFn: () => fetchAll('PatientRightsRequest', { patient_id: patient.id }, '-received_at'),
    enabled: Boolean(user),
  });
  const requests = data?.records || [];

  const exportFile = useMutation({
    mutationFn: async (format) => {
      const content = await collectPatientData(patient.id);
      // Un dossier ne sort pas de l'application sans laisser de trace.
      const logged = await recordPatientAccess({
        patientId: patient.id,
        action: 'EXPORT',
        resourceType: 'Dossier',
        details: JSON.stringify({ format, complet: content.incomplete.length === 0 }),
      });
      if (!logged) throw new Error('journal');

      const name = getPatientDisplayName(content.patient) || 'Patient';
      if (format === 'json') downloadTextFile(toJson(content), `dossier-patient-${today()}.json`, 'application/json');
      else {
        const { data: practice } = await base44.functions.invoke('cabinet', { action: 'letterheads' }).catch(() => ({ data: {} }));
        const doctors = [...(practice.doctors || []), user];
        printDoc({ title: `Dossier de ${name}`, body: toHtml(content, name, (email) => paperName(doctors.find((doctor) => email && doctor.email === email))) });
      }
      return content;
    },
    onSuccess: ({ incomplete, relatives }) => {
      if (relatives) {
        toast.info('Les liens avec d\'autres patients ne sont pas dans la copie', { description: 'Ils diraient que ces personnes sont aussi suivies ici.', duration: 12000 });
      }
      if (incomplete.length) {
        toast.warning('Export incomplet', { description: `Non lu en entier : ${incomplete.join(', ')}.`, duration: 15000 });
      }
    },
    onError: (error) => {
      console.error('Export du patient :', error);
      toast.error("L'export n'a pas été fait", {
        description: error?.message === 'journal'
          ? "Il n'a pas pu être inscrit au journal. Réessayez dans un instant."
          : 'Le dossier n\'a pas pu être lu. Vérifiez la connexion.',
      });
    },
  });
  const exporting = exportFile.isPending;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Scale className="h-6 w-6 text-blue-600" />
          Droits du patient
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <Restrictions patient={patient} canLift={canLift} />

        <div className="space-y-3">
          <Button onClick={() => setCreating(true)} disabled={!user}>
            <Plus /> Enregistrer une demande
          </Button>
          {isError && <p role="alert" className="text-sm text-red-700">Les demandes n'ont pas pu être chargées.</p>}
          {data && !data.complete && <p role="alert" className="text-sm text-red-700">La liste des demandes est incomplète.</p>}
          {data && !requests.length && <p className="text-sm text-muted-foreground">Aucune demande enregistrée.</p>}
          {requests.length > 0 && (
            <ul className="space-y-3">
              {requests.map((request) => <RightsRequestItem key={request.id} request={request} user={user} />)}
            </ul>
          )}
          {user && !isAdmin && (
            <p className="text-sm text-muted-foreground">
              Vous voyez les demandes que vous avez enregistrées ou qui vous sont confiées. L'administrateur du cabinet voit toutes celles du cabinet.
            </p>
          )}
        </div>

        {canExport && (
          <div className="space-y-3 border-t pt-5">
            <h3 className="font-semibold">Copie du dossier</h3>
            <p className="text-sm text-muted-foreground">
              La copie reprend ce que vous avez le droit de lire. Relisez-la avant de la remettre et retirez ce qui
              concerne une autre personne. Le fichier n'est pas protégé par un mot de passe.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button variant="outline" onClick={() => exportFile.mutate('impression')} disabled={exporting}>
                {exporting ? <Loader2 className="animate-spin" /> : <Printer />} Imprimer
              </Button>
              <Button variant="outline" onClick={() => exportFile.mutate('json')} disabled={exporting}>
                {exporting ? <Loader2 className="animate-spin" /> : <Download />} Fichier JSON
              </Button>
            </div>
          </div>
        )}

        {creating && <NewRequestDialog patient={patient} user={user} onClose={() => setCreating(false)} />}
      </CardContent>
    </Card>
  );
}
