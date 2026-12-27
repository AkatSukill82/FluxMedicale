import React from 'react';
import TreatmentSheetButton from '../../medications/TreatmentSheetButton';
import PatientMedicationTasks from '../../prescriptions/PatientMedicationTasks';
import PrescriptionRenewalPanel from '../../prescriptions/PrescriptionRenewalPanel';
import ServiceNotice from '../../services/ServiceNotice';
import MedicationManager from '../MedicationManager';
import { Section } from '../record/FactSections';
import Panes from '../record/Panes';
import { Day } from '../record/PrescriptionView';
import { momentsOf } from '../record/readNote';
import { treatmentLines } from '../treatment';
import ChapitreIVTab from './ChapitreIVTab';

/** Le traitement en cours, une case par médicament, et sa journée quand la posologie est tout à fait claire. */
function Treatment({ patient, safetyData }) {
  const lines = treatmentLines(safetyData.ongoingMeds);
  return (
    <Section
      title="Traitement en cours" look="ordonnance" isLoading={safetyData.isLoading} isError={safetyData.dataUnavailable && !safetyData.isLoading}
      isEmpty={lines.length === 0} empty="Aucun traitement encodé."
      footer={lines.length > 0 && <TreatmentSheetButton patient={patient} safetyData={safetyData} className="mt-2.5" />}
    >
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-2">
        {lines.map(({ title, dosage, posology, text }) => {
          const moments = momentsOf(posology);
          return (
            <li key={text} className="flex flex-col rounded-lg bg-green-50/70 p-3">
              {posology || text === title
                ? <><p translate="no" className="break-words text-base font-semibold leading-snug">{[title, dosage].filter(Boolean).join(' ')}</p>{posology && <p translate="no" className="break-words">{posology}</p>}</>
                : <p translate="no" className="break-words">{text}</p>}
              {moments && <div className="mt-auto"><Day moments={moments} /></div>}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/**
 * Médicaments du patient : à gauche ce qu'il prend et ses ordonnances, à droite la nouvelle ordonnance.
 *
 * @param {React.ReactNode} [writing]  la nouvelle ordonnance
 * @param {(isDirty: boolean) => void} onDirtyChange  un médicament est en cours de saisie
 */
export default function MedicationsTab({ patient, safetyData, canSeeMedical, canPrescribe, writing, onDirtyChange }) {
  return (
    <Panes
      look="ordonnance" label="Médicaments du patient" side={writing}
      first={canSeeMedical && <PatientMedicationTasks patient={patient} canPrescribe={canPrescribe} />}
    >
      <ServiceNotice services={['recipE', 'chapterIV', 'connexion']} />
      {canSeeMedical && <Treatment patient={patient} safetyData={safetyData} />}
      {canSeeMedical && <MedicationManager patient={patient} onDirtyChange={onDirtyChange} />}
      <PrescriptionRenewalPanel patient={patient} canRenew={canPrescribe} />
      <ChapitreIVTab patient={patient} />
    </Panes>
  );
}
