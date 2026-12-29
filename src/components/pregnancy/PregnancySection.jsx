import React, { useState } from 'react';
import { differenceInYears, format } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { parseLocalDate } from '../agenda/agendaUtils';
import { Section } from '../patients/record/FactSections';
import { formatDate } from '../prescriptions/drugSafety';
import { ageOn, ageText, OUTCOMES, pregnancyOn, SOURCES, TERM_DAYS, weekDates } from './pregnancy';
import PregnancyForm from './PregnancyForm';
import { usePregnancies } from './usePregnancies';

const today = () => format(new Date(), 'yyyy-MM-dd');
/** Sans grossesse notée, la rubrique ne se propose qu'à ces âges. Une fiche existante se lit toujours. */
const isOfAge = ({ birthDate }) => { const born = parseLocalDate(birthDate); return !born || (differenceInYears(new Date(), born) >= 11 && differenceInYears(new Date(), born) <= 55); };

/** En haut du dossier : elle se voit dans tous les onglets, aussi en prescrivant. */
export function PregnancyPill({ patient }) {
  const { ongoing } = usePregnancies(patient);
  if (!ongoing) return null;
  const age = ageOn(ongoing, today());
  return <p className="tabular rounded-full bg-purple-200 px-2.5 py-0.5 text-sm font-medium text-purple-950">{age ? `Enceinte : ${ageText(age)}` : 'Grossesse notée en cours, à vérifier'}</p>;
}

/** Âge de la grossesse le jour d'une consultation. */
export function useAgeOn(patient, date) {
  const { pregnancies } = usePregnancies(patient);
  const found = date && pregnancyOn(pregnancies, date);
  return found ? ageOn(found, date) : null;
}

function Ongoing({ pregnancy }) {
  const now = today();
  const age = ageOn(pregnancy, now);
  const counts = [pregnancy.gestite && `G${pregnancy.gestite}`, Number.isInteger(pregnancy.parite) && `P${pregnancy.parite}`].filter(Boolean).join(' ');
  const late = age ? age.days - TERM_DAYS : 0;
  const coming = weekDates(pregnancy).filter(({ date }) => date > now);
  return (
    <div className="space-y-2.5">
      {age ? (
        <div>
          <p className="flex items-baseline justify-between gap-2"><span className="tabular text-lg font-semibold">{ageText(age)}</span>{counts && <span translate="no" className="tabular font-medium text-muted-foreground">{counts}</span>}</p>
          <div aria-hidden="true" className="mt-1.5 h-2 overflow-hidden rounded-full bg-purple-100"><div className="h-full rounded-full bg-purple-400" style={{ width: `${Math.min(100, (age.days / TERM_DAYS) * 100)}%` }} /></div>
        </div>
      ) : <p className="font-medium text-orange-900">Le terme est passé depuis longtemps. Notez la fin de cette grossesse.</p>}
      <p className="tabular">
        <span className="font-medium">{`Terme prévu le ${formatDate(pregnancy.terme)}`}</span>
        <span className="block text-muted-foreground">{late > 0 ? (late > 1 ? `Dépassé de ${late} jours` : 'Dépassé de 1 jour') : SOURCES[pregnancy.terme_source] || SOURCES.medecin}</span>
      </p>
      {age && coming.length > 0 && (
        <ul aria-label="Dates des prochaines semaines" className="space-y-0.5 rounded-md bg-purple-50 px-2.5 py-2">
          {coming.slice(0, 4).map(({ week, date }) => (
            <li key={week} className="tabular flex justify-between gap-2">
              <span className="font-medium">{`${week} semaines`}</span>
              <span className="text-muted-foreground">{format(parseLocalDate(date), 'd MMMM', { locale: dateLocale })}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** La grossesse en cours, son terme et les dates de chaque étape ; les précédentes en dessous. */
export default function PregnancySection({ patient, currentUser, canEdit, isAsked = false }) {
  const { pregnancies, ongoing, isLoading, isError } = usePregnancies(patient);
  const [editing, setEditing] = useState(null); // fiche ouverte dans le formulaire ; {} pour une nouvelle
  const ended = pregnancies.filter(({ statut }) => statut === 'TERMINEE');
  if (!isAsked && !ongoing && !ended.length && (patient.gender === 'male' || !canEdit || !isOfAge(patient))) return null;

  if (editing) {
    return (
      <PregnancyForm
        key={editing.id || 'new'} patient={patient} pregnancy={editing} others={pregnancies.filter(({ id }) => id !== editing.id)} userEmail={currentUser?.email}
        onClose={() => setEditing(null)}
      />
    );
  }
  return (
    <Section
      title="Grossesse" look="grossesse" isLoading={isLoading} isError={isError && patient.gender !== 'male'} isEmpty={!ongoing} empty="Aucune grossesse en cours."
      onOpen={canEdit ? () => setEditing(ongoing || {}) : undefined}
      footer={ended.length > 0 && (
        <ul className="mt-2 text-muted-foreground">
          {ended.map((one) => (
            <li key={one.id}>
              <button
                type="button" disabled={!canEdit} onClick={() => setEditing(one)}
                className="tabular w-full rounded-md py-1 text-left enabled:hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11"
              >
                <span>{OUTCOMES[one.issue] || 'Terminée'}</span> <span>{formatDate(one.fin)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    >
      {ongoing && <Ongoing pregnancy={ongoing} />}
    </Section>
  );
}
