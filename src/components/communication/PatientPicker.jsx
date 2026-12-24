import React, { useState } from 'react';
import { Input } from '@/components/ui/input';
import { X } from 'lucide-react';
import { getPatientDisplayName } from '../agenda/agendaUtils';

/**
 * Choix d'un patient par recherche : reste utilisable avec toute la patientèle,
 * là où une liste déroulante oblige à la tronquer. `isFixed` : fiche déjà enregistrée, son patient ne change plus.
 */
export default function PatientPicker({ id, patients, value, valueName, onSelect, isLoading = false, isFixed = false }) {
  const [recherche, setRecherche] = useState('');
  const terme = recherche.trim().toLowerCase();
  const actif = terme.length >= 2;

  const trouves = actif
    ? patients.filter(p => {
        const nom = getPatientDisplayName(p).toLowerCase();
        return terme.split(/\s+/).every(mot => nom.includes(mot));
      })
    : [];

  if (value) {
    const nom = getPatientDisplayName(patients.find(p => p.id === value)) || valueName || 'Patient sans nom';
    return (
      <div className="flex h-10 items-center justify-between gap-2 rounded-md border px-3 text-sm">
        <span className="truncate">{nom}</span>
        {!isFixed && (
          <button type="button" aria-label="Changer de patient" onClick={() => onSelect(null)}>
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div>
      <Input
        id={id}
        value={recherche}
        onChange={(e) => setRecherche(e.target.value)}
        placeholder="Tapez au moins 2 lettres du nom..."
        autoComplete="off"
      />
      {actif && (
        <div className="mt-1 max-h-44 overflow-y-auto rounded-md border divide-y text-sm">
          {trouves.slice(0, 20).map(patient => (
            <button
              type="button"
              key={patient.id}
              onClick={() => { onSelect(patient); setRecherche(''); }}
              className="flex w-full justify-between gap-2 px-3 py-2 text-left hover:bg-slate-50"
            >
              <span>{getPatientDisplayName(patient)}</span>
              <span className="text-slate-500">{patient.birthDate?.split('-').reverse().join('/')}</span>
            </button>
          ))}
          {trouves.length === 0 && (
            <p className="px-3 py-2 text-slate-500">{isLoading ? 'Chargement...' : 'Aucun patient trouvé'}</p>
          )}
          {trouves.length > 20 && (
            <p className="px-3 py-2 text-slate-500">{trouves.length - 20} autres résultats, précisez le nom</p>
          )}
        </div>
      )}
    </div>
  );
}
