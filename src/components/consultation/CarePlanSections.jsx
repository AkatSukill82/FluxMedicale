import React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import MedicationEditor from '../medications/MedicationEditor';
import SickLeaveDates from './SickLeaveDates';
import { addWeeks, format } from 'date-fns';
import { CERTIFICATE_LABELS, followUpDate } from './consultationPayload';
import { formatDate } from '../prescriptions/drugSafety';

/** Parties qu'on peut ajouter à la consultation, et ce qu'elles remplissent dans carePlanData. */
export const PLAN_FIELDS = {
  lab_orders: ['lab_orders', 'lab_clinical_info', 'lab_check_date'],
  certificates: ['certificate_type', 'cert_start_date', 'cert_end_date', 'cert_outings', 'certificate_notes'],
  followup: ['followup_delay', 'followup_notes'],
  referral: ['referral_specialty', 'referral_notes', 'referral_check_date'],
};

export default function CarePlanSection({ id, ...props }) {
  const { carePlanData, setCarePlanData, visitDay } = props;
  switch (id) {
    case 'medications': return <MedicationsSection {...props} />;
    case 'lab_orders': return <LabOrdersSection data={carePlanData} onChange={setCarePlanData} />;
    case 'certificates': return <CertificatesSection data={carePlanData} onChange={setCarePlanData} visitDay={visitDay} />;
    case 'followup': return <FollowUpSection data={carePlanData} onChange={setCarePlanData} />;
    case 'referral': return <ReferralSection data={carePlanData} onChange={setCarePlanData} />;
    default: return null;
  }
}

function MedicationsSection({ patient, selectedMedications, setSelectedMedications, consultationData, prescriptionSafety, onChapterIV }) {
  return (
    <MedicationEditor
      patient={patient} medications={selectedMedications} setMedications={setSelectedMedications} safetyData={prescriptionSafety}
      diagnosis={consultationData?.diagnostic} onChapterIV={onChapterIV}
      // Sur grand écran, le rappel du dossier reste à côté.
      currentClassName="xl:hidden"
    />
  );
}

function LabOrdersSection({ data, onChange }) {
  const COMMON_LABS = [
    'Biologie sanguine complète', 'CRP', 'Glycémie à jeun', 'HbA1c',
    'Bilan lipidique', 'TSH', 'Ferritine', 'Vitamine D', 'Créatinine/eGFR',
    'Bandelette urinaire', 'ECG', 'Radiographie thorax', 'Échographie abdominale'
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 mb-2">
        {COMMON_LABS.map(lab => (
          <Button
            key={lab}
            variant="outline"
            onClick={() => onChange({ ...data, lab_orders: (data.lab_orders ? data.lab_orders + '\n' : '') + '- ' + lab })}
          >
            + {lab}
          </Button>
        ))}
      </div>
      <Textarea
        aria-label="Examens demandés"
        value={data.lab_orders || ''}
        onChange={(e) => onChange({ ...data, lab_orders: e.target.value })}
        placeholder="Analyses de sang, imagerie, bilans demandés..."
        className="h-28 resize-none"
      />
      <Textarea
        value={data.lab_clinical_info || ''}
        onChange={(e) => onChange({ ...data, lab_clinical_info: e.target.value })}
        placeholder="Renseignements cliniques pour le biologiste ou le radiologue"
        className="h-20 resize-none"
      />
      <PlanNotice>
        Ce texte va dans la note. Rien n&apos;est envoyé au laboratoire : remettez au patient votre formulaire de demande.
      </PlanNotice>
      <TaskDate
        id="lab-check-date"
        label="Me rappeler de vérifier les résultats le"
        value={data.lab_check_date}
        onChange={(lab_check_date) => onChange({ ...data, lab_check_date })}
      />
    </div>
  );
}

/** Ce que l'enregistrement fera vraiment de cette rubrique. */
function PlanNotice({ children }) {
  return <p className="rounded-2xl bg-blue-50 p-3 text-sm text-blue-900">{children}</p>;
}

/** Date d'une tâche de suivi. Vide : aucune tâche n'est créée. */
function TaskDate({ id, label, value, onChange }) {
  const suggestion = format(addWeeks(new Date(), 2), 'yyyy-MM-dd');
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input id={id} type="date" className="w-48" value={value || ''} min={format(new Date(), 'yyyy-MM-dd')} onChange={(e) => onChange(e.target.value)} />
        {value
          ? <Button variant="ghost" onClick={() => onChange('')}>Retirer</Button>
          : <Button variant="outline" onClick={() => onChange(suggestion)}>Dans 2 semaines</Button>}
      </div>
      <p className="text-sm text-muted-foreground">
        {value ? 'Une tâche sera créée dans le dossier du patient.' : 'Sans date, aucune tâche n\'est créée.'}
      </p>
    </div>
  );
}

function CertificatesSection({ data, onChange, visitDay }) {
  const start = data.cert_start_date || visitDay;
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Type de certificat">
        {Object.entries(CERTIFICATE_LABELS).map(([type, label]) => (
          <Button
            key={type}
            variant={data.certificate_type === type ? 'default' : 'outline'}
            aria-pressed={data.certificate_type === type}
            className="h-auto min-h-12 whitespace-normal py-2"
            onClick={() => onChange({ ...data, certificate_type: data.certificate_type === type ? '' : type })}
          >
            {type === 'personnalise' ? 'Certificat à rédiger' : label}
          </Button>
        ))}
      </div>

      {data.certificate_type === 'arret_travail' && (
        <SickLeaveDates
          start={start} end={data.cert_end_date} outings={data.cert_outings}
          onChange={({ start: cert_start_date, end: cert_end_date, outings: cert_outings }) => onChange({ ...data, cert_start_date, cert_end_date, cert_outings })}
        />
      )}

      <Textarea
        value={data.certificate_notes || ''}
        onChange={(e) => onChange({ ...data, certificate_notes: e.target.value })}
        placeholder="Texte imprimé sur le certificat (restrictions, remarques…). N'y mettez pas de diagnostic."
        className="h-20 resize-none"
      />
      {data.certificate_type && (
        <PlanNotice>Le certificat sera créé à l&apos;enregistrement, à imprimer et à signer. Il n&apos;est envoyé à personne.</PlanNotice>
      )}
    </div>
  );
}

function FollowUpSection({ data, onChange }) {
  const FOLLOWUP_OPTIONS = ['1 semaine', '2 semaines', '1 mois', '3 mois', '6 mois', 'Si pas d\'amélioration'];
  const due = followUpDate(data.followup_delay);

  return (
    <div className="space-y-3">
      <Label className="text-sm">Revoir le patient dans</Label>
      <div className="flex flex-wrap gap-2">
        {FOLLOWUP_OPTIONS.map(opt => (
          <Button
            key={opt}
            variant={data.followup_delay === opt ? "default" : "outline"}
            aria-pressed={data.followup_delay === opt}
            onClick={() => onChange({ ...data, followup_delay: data.followup_delay === opt ? '' : opt })}
          >
            {opt}
          </Button>
        ))}
      </div>
      <Textarea
        value={data.followup_notes || ''}
        onChange={(e) => onChange({ ...data, followup_notes: e.target.value })}
        placeholder="Consignes de suivi, signes d'alerte"
        className="h-20 resize-none"
      />
      <PlanNotice>
        {due
          ? `Une tâche « Revoir le patient » sera créée pour le ${formatDate(due)}, dans le dossier du patient. Aucun rendez-vous n'est pris : fixez-le dans l'agenda.`
          : "Ce texte va dans la note. Aucun rendez-vous n'est pris et rien n'est envoyé au patient."}
      </PlanNotice>
    </div>
  );
}

function ReferralSection({ data, onChange }) {
  const SPECIALTIES = [
    'Cardiologue', 'Dermatologue', 'ORL', 'Ophtalmologue', 'Pneumologue',
    'Gastro-entérologue', 'Rhumatologue', 'Neurologue', 'Urologue', 'Gynécologue',
    'Orthopédiste', 'Psychiatre', 'Endocrinologue', 'Chirurgien'
  ];

  return (
    <div className="space-y-3">
      <Label className="text-sm">Spécialité</Label>
      <div className="flex flex-wrap gap-2">
        {SPECIALTIES.map(spec => (
          <Button
            key={spec}
            variant={data.referral_specialty === spec ? "default" : "outline"}
            aria-pressed={data.referral_specialty === spec}
            onClick={() => onChange({ ...data, referral_specialty: data.referral_specialty === spec ? '' : spec })}
          >
            {spec}
          </Button>
        ))}
      </div>
      <Textarea
        value={data.referral_notes || ''}
        onChange={(e) => onChange({ ...data, referral_notes: e.target.value })}
        placeholder="Motif du renvoi, question posée au spécialiste"
        className="h-24 resize-none"
      />
      <PlanNotice>
        Ce texte va dans la note. La lettre n&apos;est ni créée ni envoyée : rédigez-la avec ⋯, puis « Certificat ou document ».
      </PlanNotice>
      <TaskDate
        id="referral-check-date"
        label="Me rappeler de vérifier la réponse le"
        value={data.referral_check_date}
        onChange={(referral_check_date) => onChange({ ...data, referral_check_date })}
      />
    </div>
  );
}