import React, { useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertTriangle,
  CheckCircle,
  Clock,
  FileText,
  Loader2,
  MinusCircle,
  Sparkles
} from 'lucide-react';
import { toast } from 'sonner';
import { addDays, format } from 'date-fns';
import { recordAudit } from '@/lib/auditLog';
import { escapeHtml } from '@/lib/sanitizeHtml';
import { formatDate, getMaxDurationDays, toDate } from './drugSafety';
import { invalidatePrescriptionQueries } from './usePatientSafetyData';
import { getPatientFullName, NOT_SENT_MESSAGE, savePrescription } from './prescriptionService';

const STEPS = [
  { id: 'prescription', label: "1. Création de l'ordonnance", hint: 'Enregistrée dans FluxMed, sans transmission à Recip-e' },
  { id: 'document', label: '2. Document au dossier', hint: 'Brouillon à relire et à signer' },
  { id: 'email', label: '3. Information du patient', hint: 'E-mail sans détail médical' },
  { id: 'reminder', label: '4. Rappel de renouvellement', hint: 'Deux semaines avant la fin du traitement' }
];

const STEP_STYLES = {
  waiting: { box: 'bg-muted', icon: <Clock className="w-5 h-5 text-muted-foreground" /> },
  running: { box: 'bg-blue-50 border-blue-200', icon: <Loader2 className="w-5 h-5 animate-spin text-blue-600" /> },
  done: { box: 'bg-green-50 border-green-200', icon: <CheckCircle className="w-5 h-5 text-green-600" /> },
  skipped: { box: 'bg-muted', icon: <MinusCircle className="w-5 h-5 text-muted-foreground" /> },
  error: { box: 'bg-red-50 border-red-200', icon: <AlertTriangle className="w-5 h-5 text-red-600" /> }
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
export default function AutomatedRenewalWorkflow({ renewalRequest, onClose }) {
  const queryClient = useQueryClient();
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
      const note = error?.response?.data?.error || error?.message || 'Erreur inconnue';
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
            medicaments: toMedicaments(renewalRequest.medications)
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
          content_html: buildDocumentHtml({ prescription: saved, patient, doctor }),
          status: 'DRAFT',
          created_by: doctor.email
        });
      });

      await tryStep('email', async () => {
        if (request?.notification_sent) return;
        const to = patient.telecom?.find(t => t.system === 'email')?.value;
        if (!to) return { skipped: "Aucune adresse e-mail : prévenez le patient d'une autre façon." };
        await base44.integrations.Core.SendEmail({
          to,
          subject: 'Votre demande de renouvellement a été approuvée',
          body: `Bonjour,

Votre médecin a approuvé votre demande de renouvellement d'ordonnance.

Contactez le cabinet pour recevoir l'ordonnance signée : c'est ce document que vous devrez présenter à la pharmacie.

Cordialement,
Dr ${doctor.full_name || ''}`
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
          message: `Votre traitement se termine le ${format(treatmentEnd, 'dd/MM/yyyy')}. Contactez le cabinet pour le renouveler.`,
          date_rappel: reminderDate.toISOString(),
          canal: 'email',
          statut: 'planifie',
          contact_email: patient.telecom?.find(t => t.system === 'email')?.value,
          medecin_email: doctor.email,
          related_entity_type: 'Prescription',
          related_entity_id: saved.id,
          delai_avant_jours: 14
        });
      });
    } catch (error) {
      console.error('Renewal workflow error:', error);
      failed = true;
      setErrorMessage(error?.response?.data?.error || error?.message || '');
    } finally {
      invalidatePrescriptionQueries(queryClient);
      queryClient.invalidateQueries({ queryKey: ['renewal-requests'] });
    }

    setStatus(failed ? 'ERROR' : 'COMPLETED');
    if (failed) toast.error("Certaines étapes du renouvellement n'ont pas abouti");
    else toast.success('Ordonnance renouvelée', { description: NOT_SENT_MESSAGE });
  };

  return (
    <Card className="border-2 border-primary/20">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-primary" />
          Suites du renouvellement
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-3" aria-live="polite">
          {STEPS.map(step => {
            const { state = 'waiting', note } = steps[step.id] || {};
            return (
              <div key={step.id} className={`flex items-center gap-3 p-3 rounded-lg border ${STEP_STYLES[state].box}`}>
                {STEP_STYLES[state].icon}
                <div className="flex-1">
                  <p className="font-medium">{step.label}</p>
                  <p className="text-xs text-muted-foreground">{note || step.hint}</p>
                </div>
              </div>
            );
          })}
        </div>

        {(status === 'IDLE' || status === 'ERROR') && (
          <Button onClick={executeWorkflow} className="w-full bg-primary hover:bg-primary/90">
            <Sparkles className="w-4 h-4 mr-2" />
            {status === 'ERROR' ? 'Reprendre les étapes manquantes' : "Créer l'ordonnance et prévenir le patient"}
          </Button>
        )}

        {status === 'COMPLETED' && (
          <Alert className="bg-green-50 border-green-200">
            <CheckCircle className="w-4 h-4 text-green-600" />
            <AlertDescription className="text-green-900">
              <strong>Renouvellement enregistré.</strong> {NOT_SENT_MESSAGE}
            </AlertDescription>
          </Alert>
        )}

        {status === 'ERROR' && (
          <Alert className="bg-red-50 border-red-200">
            <AlertDescription className="text-red-900">
              {prescription
                ? "L'ordonnance est enregistrée, mais des étapes ont échoué. La reprise ne créera pas de seconde ordonnance."
                : `L'ordonnance n'a pas été créée. ${errorMessage}`}
            </AlertDescription>
          </Alert>
        )}

        {prescription && (
          <Card className="bg-blue-50 border-blue-200">
            <CardContent className="p-4 text-sm space-y-1">
              <p className="font-medium flex items-center gap-2">
                <FileText className="w-4 h-4" />
                Ordonnance du {formatDate(prescription.date_prescription)}
              </p>
              <ul className="text-xs list-disc list-inside">
                {(prescription.medicaments || []).map((med, idx) => (
                  <li key={idx}>{med.nom_produit} — {med.posologie}</li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}

        {onClose && status === 'COMPLETED' && (
          <Button variant="outline" className="w-full" onClick={onClose}>Fermer</Button>
        )}
      </CardContent>
    </Card>
  );
}
