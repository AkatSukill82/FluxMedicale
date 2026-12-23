import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AlertTriangle, Pill, RefreshCw } from 'lucide-react';
import IntegrationStatusBanner from '@/components/integrations/IntegrationStatusBanner';
import { getDrugName } from '@/components/prescriptions/drugSafety';
import { usePatientSafetyData } from '@/components/prescriptions/usePatientSafetyData';

/**
 * Schéma de médication.
 *
 * VIDIS n'est pas connecté : le panneau montre le traitement connu de FluxMed
 * (fiche patient et ordonnances en cours) et jamais de médicament fabriqué.
 */
export default function VIDISPanel({ patient }) {
  const { currentMeds, isError, isLoading } = usePatientSafetyData(patient);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Pill className="w-5 h-5 text-purple-600" />
            Schéma de médication (VIDIS)
          </CardTitle>
          <Button variant="outline" size="sm" disabled title="Bientôt disponible">
            <RefreshCw className="w-4 h-4 mr-2" />
            Charger depuis VIDIS
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <IntegrationStatusBanner service="vidis" />

        <div>
          <h4 className="font-semibold mb-3">Traitement en cours connu de FluxMed</h4>
          {isLoading ? (
            <div className="text-center py-6">
              <RefreshCw className="w-6 h-6 mx-auto text-blue-600 animate-spin" />
            </div>
          ) : (
            <>
              {isError && (
                <p role="alert" className="flex items-center gap-2 mb-3 text-sm text-red-700">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Les ordonnances n'ont pas pu être chargées : cette liste est incomplète.
                </p>
              )}
              {currentMeds.length === 0 && !isError && (
                <p className="text-sm text-muted-foreground">
                  Aucun traitement encodé. Le patient peut prendre des médicaments prescrits ailleurs : interrogez-le.
                </p>
              )}
              <ul className="space-y-2">
                {currentMeds.map((med) => (
                  <li key={getDrugName(med)} className="p-3 border rounded-lg">
                    <p className="font-medium">{getDrugName(med)}</p>
                    {typeof med === 'object' && med.posologie && (
                      <p className="text-sm text-muted-foreground">{med.posologie}</p>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
