import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Pencil } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { READ_ON } from '@/data/careTrajectories';
import { isSpecialist } from '@/data/specialites';
import { patientStatus } from '../facturation/tarifs';
import { useSenders } from '../letters/useLetters';
import { useOfflineConsultations } from '../offline/useOfflineData';
import { Section } from '../patients/record/FactSections';
import { formatDate } from '../prescriptions/drugSafety';
import { deadlinesOf, rulesOf } from './trajectories';
import TrajectoryForm from './TrajectoryForm';
import { useTrajectories } from './useTrajectories';

const period = ({ from, to }) => `Du ${formatDate(from)} au ${formatDate(to)}`;
const specialistDay = ({ day }) => (day ? `Notée le ${formatDate(day)}` : 'Pas trouvée dans le dossier');
/** Libellé, ce que dit le dossier, et la période qui compte. */
const LINES = {
  contacts: (d) => [`Généraliste : ${d.wanted} consultations ou visites par an`, d.found > 0 ? `${d.found} dans le dossier` : 'Pas trouvé dans le dossier', period(d)],
  specialistBefore: (d) => ["Spécialiste : consultation de l'année précédente", specialistDay(d), `Compte encore jusqu'au ${formatDate(d.to)}`],
  specialist: (d) => ['Spécialiste : 1 consultation par an', specialistDay(d), period(d)],
  opening: (d) => ['Code 400374 : une seule fois', d.day ? `Attesté le ${formatDate(d.day)}` : 'Pas trouvé dans vos factures', 'Ensuite, la mutualité paie seule chaque année, si elle a payé le DMG.'],
  dmg: (d) => ['DMG au cabinet', d.hasDmg ? 'Noté dans le dossier' : d.hasDmg === false ? "Noté : il n'est pas au cabinet" : 'Pas trouvé dans le dossier'],
};

/** Ce que la mutualité regarde, et ce que le dossier en dit. Lu seulement pour un patient qui a un trajet. */
function Deadlines({ trajectory, patient, currentUser }) {
  const { gpContacts, openingCodes } = rulesOf(trajectory.kind);
  const consultations = useOfflineConsultations(gpContacts ? patient.id : undefined);
  const { doctors, isLoading: isLoadingDoctors } = useSenders(currentUser);
  const dmgs = useQuery({ queryKey: ['dmg', patient.id], queryFn: () => base44.entities.DMG.filter({ patient_id: patient.id }) });
  const invoices = useQuery({
    queryKey: ['invoices', 'trajectory', patient.id], queryFn: () => base44.entities.Invoice.filter({ patient_id: patient.id }, '-invoice_date', 1000), enabled: !!openingCodes,
  });
  if (isLoadingDoctors || [consultations, dmgs, invoices].some((query) => query.isLoading)) return <p className="text-muted-foreground">Chargement…</p>;
  const list = deadlinesOf(trajectory, {
    consultations: consultations.data, specialists: doctors.filter(isSpecialist).map(({ email }) => email), invoices: invoices.data,
    hasDmg: dmgs.data && patientStatus({ patient, dmgs: dmgs.data, doctorInami: currentUser?.numero_inami }).hasDmg,
  }, format(new Date(), 'yyyy-MM-dd'));
  if (!list.length) return null;
  return (
    <dl className="space-y-1.5">
      {list.map((deadline) => {
        const [label, value, note] = LINES[deadline.key](deadline);
        return (
          <div key={deadline.key}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium">{deadline.isUnread ? "N'a pas pu être lu" : value}</dd>
            {note && <dd className="tabular text-muted-foreground">{note}</dd>}
          </div>
        );
      })}
    </dl>
  );
}

const stateOf = ({ status, start_date: start, end_date: end }) => {
  if (status === 'TERMINE') return end ? `Terminé le ${formatDate(end)}` : 'Terminé';
  if (status === 'EN_ATTENTE') return 'En attente de la mutualité';
  return `En cours depuis le ${formatDate(start)}`;
};

/** Trajets de soins du patient : ce qui est noté, et les échéances de la mutualité. Un rappel, jamais un conseil. */
export default function TrajectorySection({ patient, currentUser, canEdit }) {
  const { data: trajectories = [], isLoading, isPending } = useTrajectories(patient.id);
  const [editing, setEditing] = useState(null); // fiche ouverte dans le formulaire ; {} pour une nouvelle
  const open = trajectories.filter(({ status }) => status !== 'TERMINE');
  const ended = trajectories.filter(({ status }) => status === 'TERMINE');

  if (editing) {
    return (
      <TrajectoryForm
        key={editing.id || 'new'} patient={patient} trajectory={editing} others={trajectories.filter(({ id }) => id !== editing.id)} userEmail={currentUser?.email}
        onOther={() => setEditing({})} onClose={() => setEditing(null)}
      />
    );
  }
  return (
    <Section
      title="Trajet de soins" look="trajet" isLoading={isLoading} isError={isPending && !isLoading} isEmpty={open.length === 0} empty="Aucun trajet en cours."
      onOpen={canEdit && open.length < 2 ? () => setEditing(open[0] || {}) : undefined}
      footer={ended.length > 0 && (
        <ul className="mt-2 space-y-1 text-muted-foreground">
          {ended.map((trajectory) => (
            <li key={trajectory.id}>
              <button
                type="button" disabled={!canEdit} onClick={() => setEditing(trajectory)}
                className="w-full rounded-md py-1 text-left enabled:hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11"
              >
                <span className="block">{rulesOf(trajectory.kind).label}</span>
                <span className="tabular block">{stateOf(trajectory)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    >
      <div className="space-y-3">
        {open.map((trajectory) => {
          const { label, page } = rulesOf(trajectory.kind);
          return (
            <div key={trajectory.id} className="space-y-2">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <h4 className="font-semibold leading-snug">{label}</h4>
                  <p className="tabular text-muted-foreground">{stateOf(trajectory)}</p>
                  {trajectory.specialist_name && <p className="break-words text-muted-foreground">Spécialiste : <span translate="no">{trajectory.specialist_name}</span></p>}
                </div>
                {canEdit && open.length > 1 && (
                  <Button
                    variant="ghost" size="icon" aria-label={`Modifier : ${label}`} onClick={() => setEditing(trajectory)}
                    className="h-9 w-9 text-muted-foreground [&_svg]:size-4 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
                  >
                    <Pencil />
                  </Button>
                )}
              </div>
              <Deadlines trajectory={trajectory} patient={patient} currentUser={currentUser} />
              <a href={page} target="_blank" rel="noreferrer" className="block underline underline-offset-2">Règles de l&apos;INAMI, lues le {formatDate(READ_ON)}</a>
            </div>
          );
        })}
        <p className="text-muted-foreground">Compté d&apos;après ce dossier. La mutualité compte ce qui est attesté. Rien ne lui est envoyé d&apos;ici.</p>
      </div>
    </Section>
  );
}
