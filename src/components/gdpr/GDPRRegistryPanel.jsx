import React from 'react';
import RightsRequestsRegister from './RightsRequestsRegister';
import ProcessingRegister from './ProcessingRegister';
import BreachRegister from './BreachRegister';

/** Registres du cabinet, réservés à l'administrateur (page Audit). */
export default function GDPRRegistryPanel() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Registres</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Demandes des patients, traitements de données et incidents. À tenir à la disposition de l'Autorité de protection des données.
        </p>
      </div>
      <RightsRequestsRegister />
      <BreachRegister />
      <ProcessingRegister />
    </div>
  );
}
