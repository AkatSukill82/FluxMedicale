import React from 'react';
import { formatDate } from '../prescriptions/drugSafety';
import { percentileBand } from './whoGrowth';

export const MEASURES = {
  weight: { label: 'Poids', unit: 'kg', field: 'poids_kg' },
  height: { label: 'Taille', unit: 'cm', field: 'taille_cm' },
  head: { label: 'Périmètre crânien', unit: 'cm', field: 'perimetre_cranien_cm' },
};

/**
 * Dernière valeur de chaque mesure, avec sa place dans la table de l'OMS quand
 * elle existe. Aucune conclusion : l'interprétation revient au médecin.
 *
 * @param {Array} measurements  mesures triées par date, avec `age_mois` à la date de la mesure
 */
export default function GrowthSummaryPanel({ gender, measurements }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {Object.entries(MEASURES).map(([measure, { label, unit, field }]) => {
        const latest = measurements.findLast((m) => m[field] > 0);
        const band = latest && percentileBand(latest[field], measure, gender, latest.age_mois);
        return (
          <div key={measure} className="rounded-2xl bg-secondary p-4">
            <p className="font-semibold">{label}</p>
            {latest ? (
              <>
                <p className="text-2xl font-extrabold">{latest[field]} {unit}</p>
                {band && <p className="font-semibold">{band}</p>}
                <p className="text-sm text-muted-foreground">
                  le {formatDate(latest.date_mesure)}, à {latest.age_mois} mois
                </p>
              </>
            ) : <p className="text-muted-foreground">Aucune mesure</p>}
          </div>
        );
      })}
    </div>
  );
}
