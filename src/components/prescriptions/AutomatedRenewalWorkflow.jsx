import React, { useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { AlertTriangle, CheckCircle, Circle, Loader2, MinusCircle } from 'lucide-react';
import { toast } from 'sonner';
import { addDays, format } from 'date-fns';
import { recordAudit } from '@/lib/auditLog';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { emailOf, emailPatient, emailRefusal } from '@/lib/patientEmail';
import { escapeHtml } from '@/lib/sanitizeHtml';
import { plainError } from '@/lib/plainError';
import { formatDate, getMaxDurationDays, toDate } from './drugSafety';
import PrescriptionPDFGenerator from './PrescriptionPDFGenerator';
import { invalidatePrescriptionQueries } from './usePatientSafetyData';
import { sameAttempt } from '../consultation/keepRecord';
import { getPatientFullName, NOT_SENT_MESSAGE, savePrescription } from './prescriptionService';
import { translateFragment } from '@/i18n/translate';

const STEPS = [
  { id: 'prescription', label: "Création de l'ordonnance", hint: 'Enregistrée dans FluxMed, sans transmission à Recip-e' },
  { id: 'document', label: 'Document au dossier', hint: 'Brouillon à relire et à signer' },
  { id: 'email', label: 'Information du patient', hint: "E-mail sans détail médical, si le patient l'accepte" },
  { id: 'reminder', label: 'Rappel de renouvellement', hint: 'Deux semaines avant la fin du traitement' }
];

const STEP_ICONS = {
  waiting: <Circle className="h-5 w-5 shrink-0 text-input" />,
  running: <Loader2 className="h-5 w-5 shrink-0 animate-spin" />,
  done: <CheckCircle className="h-5 w-5 shrink-0 text-green-600" />,
  skipped: <MinusCircle className="h-5 w-5 shrink-0 text-muted-foreground" />,
  error: <AlertTriangle className="h-5 w-5 shrink-0 text-red-600" />,
};

// La demande de renouvellement et l'ordonnance n'ont pas les mêmes champs
const toMedicaments = (medications) => (medications || []).map(med => ({
  nom_produit: med.nom_produit,
  posologie: med.posologie_actuelle,
  duree_traitement: med.duree_demandee
}));

const buildDocumentHtml = ({ prescription, patient, doctor }) => `
<h1>Ordonnance médicale</h1>
<p><strong>Patient :</strong> ${escapeHtml(getPatientFullName(patient))}</p>
<p><strong>Date :</strong> ${escapeHtml(formatDate(prescription.date_prescription))}</p>
<ol>${(prescription.medicaments || []).map(med => `
<li><strong>${escapeHtml(med.nom_produit)}</strong><br>${escapeHtml(med.posologie)}${
  med.duree_traitement ? `<br>Durée : ${escapeHtml(med.duree_traitement)}` : ''}</li>`).join('')}
</ol>
<p>Dr ${escapeHtml(doctor.full_name || doctor.email)}${doctor.numero_inami ? ` — INAMI ${escapeHtml(doctor.numero_inami)}` : ''}</p>`;

/**
 * Suites d'un renouvellement approuvé : ordonnance, document au dossier,
 * information du patient et rappel.
 *
 * L'ordonnance est rattachée à la demande dès sa création : relancer après un
 * échec reprend les étapes manquantes sans jamais en créer une deuxième.
 */
export default function AutomatedRenewalWorkflow({ renewalRequest, patient, autoStart = false, onClose }) {
  const queryClient = useQueryClient();
  const { config } = useCabinetFeatures();
  const [status, setStatus] = useState('IDLE');
  const [steps, setSteps] = useState({});
  const [errorMessage, setErrorMessage] = useState('');
  const [prescription, setPrescription] = useState(null);
  // Étapes déjà effectuées, conservées d'une relance à l'autre
  const completed = useRef(new Set());
  const prescriptionRef = useRef(null);

  const runStep = async (id, action) => {
    if (completed.current.has(id)) return;
    setSteps(prev => ({ ...prev, [id]: { state: 'running' } }));
    try {
      const { skipped } = (await action()) || {};
      completed.current.add(id);
      setSteps(prev => ({ ...prev, [id]: { state: skipped ? 'skipped' : 'done', note: skipped } }));
    } catch (error) {
      const note = plainError(error);
      setSteps(prev => ({ ...prev, [id]: { state: 'error', note } }));
      throw error;
    }
  };

  const executeWorkflow = async () => {
    setStatus('PROCESSING');
    setErrorMessage('');
    let failed = false;

    try {
      const [doctor, [patient], [request]] = await Promise.all([
        base44.auth.me(),
        base44.entities.Patient.filter({ id: renewalRequest.patient_id }),
        base44.entities.PrescriptionRenewalRequest.filter({ id: renewalRequest.id })
      ]);
      if (!patient) throw new Error('Patient introuvable');

      await runStep('prescription', async () => {
        const existingId = request?.final_prescription_id;
        if (!prescriptionRef.current && existingId) {
          [prescriptionRef.current] = await base44.entities.Prescription.filter({ id: existingId });
          if (!prescriptionRef.current) throw new Error("L'ordonnance liée à cette demande est introuvable");
        }
        if (!prescriptionRef.current) {
          prescriptionRef.current = await savePrescription({
            patient,
            currentUser: doctor,
            medicaments: toMedicaments(renewalRequest.medications),
            attempt: sameAttempt(`renouvellement-${renewalRequest.id}`, 'prescription')
          });
        }
        setPrescription(prescriptionRef.current);
        if (!existingId) {
          await base44.entities.PrescriptionRenewalRequest.update(renewalRequest.id, {
            final_prescription_id: prescriptionRef.current.id
          });
          recordAudit({
            action: 'PRESCRIPTION_RENEWED',
            target_entity: 'Prescription',
            target_id: prescriptionRef.current.id,
            details: 'Ordonnance renouvelée, enregistrée localement (non transmise à Recip-e)'
          });
        }
      });

      const saved = prescriptionRef.current;

      // Les étapes suivantes sont indépendantes : l'échec de l'une n'empêche pas les autres.
      const tryStep = async (id, action) => {
        try { await runStep(id, action); } catch (error) { console.error(error); failed = true; }
      };

      await tryStep('document', async () => {
        const title = `Ordonnance renouvelée - ${formatDate(saved.date_prescription)} (${saved.id})`;
        const existing = await base44.entities.Document.filter({ patient_id: patient.id, title });
        if (existing.length > 0) return;
        await base44.entities.Document.create({
          patient_id: patient.id,
          type: 'PRESCRIPTION',
          title,
          content_html: translateFragment(buildDocumentHtml({ prescription: saved, patient, doctor })),
          status: 'DRAFT',
          created_by: doctor.email
        });
      });

      await tryStep('email', async () => {
        if (request?.notification_sent) return;
        const refusal = emailRefusal(patient);
        if (refusal) return { skipped: `${refusal} Prévenez-le d'une autre façon.` };
        await emailPatient({
          patient,
          kind: 'renouvellement',
          cabinet: config?.cabinet_name,
          phone: config?.contact?.phone || doctor.telephone_cabinet
        });
        await base44.entities.PrescriptionRenewalRequest.update(renewalRequest.id, { notification_sent: true });
      });

      await tryStep('reminder', async () => {
        // Sans durée indiquée : trois mois, comme pour un traitement chronique
        const duration = getMaxDurationDays(saved.medicaments) || 90;
        const treatmentEnd = addDays(toDate(saved.date_prescription) || new Date(), duration);
        const reminderDate = addDays(treatmentEnd, -14);
        if (reminderDate <= new Date()) return { skipped: `Traitement de ${duration} jours : trop court pour un rappel.` };
        const existing = await base44.entities.PatientReminder.filter({ patient_id: patient.id, related_entity_id: saved.id });
        if (existing.length > 0) return;
        await base44.entities.PatientReminder.create({
          patient_id: patient.id,
          patient_name: getPatientFullName(patient),
          type: 'prescription',
          titre: "Renouvellement d'ordonnance bientôt nécessaire",
          message: `Fin du traitement prévue le ${format(treatmentEnd, 'dd/MM/yyyy')}.`,
          date_rappel: reminderDate.toISOString(),
          canal: 'email',
          statut: 'planifie',
          contact_email: emailOf(patient) || undefined,
          medecin_email: doctor.email,
          related_entity_type: 'Prescription',
          related_entity_id: saved.id,
          delai_avant_jours: 14
        });
      });
    } catch (error) {
      console.error('Renewal workflow error:', error);
      failed = true;
      setErrorMessage(plainError(error));
    } finally {
      invalidatePrescriptionQueries(queryClient);
      queryClient.invalidateQueries({ queryKey: ['renewal-requests'] });
    }

    setStatus(failed ? 'ERROR' : 'COMPLETED');
    if (failed) toast.error("Certaines étapes du renouvellement n'ont pas abouti");
    else toast.success('Ordonnance renouvelée', { description: NOT_SENT_MESSAGE });
  };

  // L'accord du médecin vaut création : pas de second bouton à toucher.
  const hasStarted = useRef(false);
  useEffect(() => {
    if (!autoStart || hasStarted.current) return;
    hasStarted.current = true;
    executeWorkflow();
  // Une seule fois, à l'ouverture.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-4">
      <ul className="divide-y rounded-2xl border" aria-live="polite">
        {STEPS.map(step => {
          const { state = 'waiting', note } = steps[step.id] || {};
          return (
            <li key={step.id} className="flex items-center gap-3 px-4 py-2.5">
              {STEP_ICONS[state]}
              <div className="flex-1">
                <p className="font-medium">{step.label}</p>
                <p className="text-sm text-muted-foreground">{note || step.hint}</p>
              </div>
            </li>
          );
        })}
      </ul>

      {status === 'ERROR' && (
        <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-red-800">
          {prescription
            ? "L'ordonnance est enregistrée, mais une étape a échoué. Reprendre ne créera pas de seconde ordonnance."
            : `L'ordonnance n'a pas été créée. ${errorMessage}`}
        </p>
      )}
      {status === 'COMPLETED' && (
        <p className="rounded-2xl bg-green-50 px-4 py-3 text-green-900"><strong>Traitement renouvelé.</strong> {NOT_SENT_MESSAGE}</p>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>{status === 'COMPLETED' && prescription && <PrescriptionPDFGenerator prescription={prescription} patient={patient} />}</div>
        {(status === 'IDLE' || status === 'ERROR') && (
          <Button onClick={executeWorkflow}>{status === 'ERROR' ? 'Reprendre' : "Créer l'ordonnance"}</Button>
        )}
        {status === 'COMPLETED' && <Button variant="outline" size="sm" onClick={onClose}>Fermer</Button>}
      </div>
    </div>
  );
}
