import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { differenceInYears, parseISO } from 'date-fns';
import { Plus } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { usualDrugs } from './medicationList';

/** Seulement les médicaments : à qui ils ont été prescrits ne sert pas ici, et n'est pas demandé. */
const loadUsual = async () => {
  const doctor = await base44.auth.me();
  return usualDrugs(await base44.entities.Prescription.filter(
    { medecin_email: doctor.email }, '-date_prescription', 200, 0, ['medicaments', 'statut_recip_e', 'date_prescription'],
  ));
};

/** Ce que le médecin prescrit le plus, avec sa dernière posologie : un geste, puis il relit. */
export default function UsualDrugs({ patient, onSelect }) {
  const { data: drugs = [] } = useQuery({ queryKey: ['usual-prescription-drugs'], queryFn: loadUsual, staleTime: 5 * 60_000 });
  if (drugs.length === 0) return null;
  // La dose d'un adulte ne se propose jamais pour un enfant, ni quand l'âge est inconnu.
  const isAdult = !!patient?.birthDate && differenceInYears(new Date(), parseISO(patient.birthDate)) >= 18;

  return (
    <section aria-label="Mes médicaments habituels" className="space-y-2">
      <p className="text-sm text-muted-foreground">
        {isAdult ? 'Mes médicaments habituels, avec ma dernière posologie' : 'Mes médicaments habituels. La dose reste à écrire selon l’âge et le poids.'}
      </p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {drugs.map((drug) => (
          <li key={drug.product_name} className="min-w-0">
            <button
              type="button"
              onClick={() => onSelect(isAdult ? drug : { ...drug, frequency: '', duration: '' })}
              className="flex h-full min-h-12 w-full items-center gap-3 rounded-2xl border bg-card px-3 py-2 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0" translate="no">
                <span className="block break-words font-medium">{drug.product_name}</span>
                {isAdult && <span className="block break-words text-sm text-muted-foreground">{[drug.frequency, drug.duration].filter(Boolean).join(', ')}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
