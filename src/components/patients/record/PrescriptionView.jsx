import React from 'react';
import { CalendarDays, Moon, Pill, Sun, Sunrise, Sunset } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getDrugName } from '../../prescriptions/drugSafety';
import PrescriptionPDFGenerator from '../../prescriptions/PrescriptionPDFGenerator';
import { NOT_SENT_MESSAGE } from '../../prescriptions/prescriptionService';
import { mentionTexts } from '../../trajectories/trajectories';
import { momentsOf } from './readNote';

const DAY = [['matin', 'Matin', Sunrise], ['midi', 'Midi', Sun], ['soir', 'Soir', Sunset], ['coucher', 'Coucher', Moon]];

/** La journée du patient. Le texte de l'ordonnance reste au-dessus : c'est lui qui compte. */
export function Day({ moments }) {
  return (
    <ul className="mt-2.5 flex gap-1.5">
      {DAY.filter(([key]) => key !== 'coucher' || moments.coucher).map(([key, label, Icon]) => (
        <li key={key} aria-hidden={!moments[key]} className={cn('flex min-w-0 flex-1 flex-col items-center rounded-lg px-1 py-1.5 text-xs', moments[key] ? 'bg-green-100 text-green-800' : 'bg-secondary text-muted-foreground opacity-60')}>
          <Icon aria-hidden="true" className="h-4 w-4" /><span>{label}</span><span className="tabular text-base font-semibold">{moments[key] || '–'}</span>
        </li>
      ))}
    </ul>
  );
}

function Drug({ drug }) {
  const moments = momentsOf(drug.posologie);
  return (
    <li className="flex flex-col rounded-xl bg-card p-4">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-green-100 text-green-700"><Pill className="h-5 w-5" /></span>
        <div className="min-w-0">
          <p translate="no" className="break-words text-lg font-semibold leading-snug">{getDrugName(drug)}</p>
          {drug.posologie && <p translate="no" className="break-words">{drug.posologie}</p>}
          {drug.instructions && <p translate="no" className="break-words text-sm text-muted-foreground">{drug.instructions}</p>}
        </div>
      </div>
      {moments && <Day moments={moments} />}
      {drug.duree_traitement && <p className="mt-auto flex items-center gap-1.5 pt-2.5 text-sm text-muted-foreground"><CalendarDays aria-hidden="true" className="h-4 w-4" /><span translate="no">{drug.duree_traitement}</span></p>}
    </li>
  );
}

/** Une ordonnance : une carte par médicament. */
export default function PrescriptionView({ prescription, patient }) {
  return (
    <div className="space-y-3">
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-2.5">
        {(prescription.medicaments || []).map((drug, index) => <Drug key={`${getDrugName(drug)}-${index}`} drug={drug} />)}
      </ul>
      <div className="space-y-3 rounded-xl bg-card p-4">
        {mentionTexts(prescription.trajectory_mentions).map((text) => <p key={text} className="font-semibold">{text}</p>)}
        {prescription.etat_electronique
          ? <p><span className="font-semibold">{prescription.etat_electronique}</span>. <span>Ordonnance électronique simulée : rien n&apos;est parti chez Recip-e.</span></p>
          : (
            <>
              <PrescriptionPDFGenerator prescription={prescription} patient={patient} />
              <p className="text-sm text-muted-foreground">{prescription.recip_e_rid ? `RID Recip-e : ${prescription.recip_e_rid}` : NOT_SENT_MESSAGE}</p>
            </>
          )}
      </div>
    </div>
  );
}
