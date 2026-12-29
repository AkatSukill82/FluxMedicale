import React from 'react';
import { Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { recordPatientAccess } from '@/lib/auditLog';
import { useAuth } from '@/lib/AuthContext';
import { withPictures } from '@/lib/paperPictures';
import { openPrintTab } from '../chapterIV/chapterIVPdf';
import { treatmentLines } from '../patients/treatment';
import { describeAllergies } from '../prescriptions/drugSafety';
import { getPatientFullName } from '../prescriptions/prescriptionService';

const LANGUAGES = [['fr', 'Français'], ['nl', 'Nederlands'], ['de', 'Deutsch'], ['en', 'English']];

/**
 * Le traitement en cours sur une feuille à remettre au patient, dans sa langue.
 *
 * @param {object} safetyData  résultat de usePatientSafetyData ; illisible ou en cours de lecture, rien ne s'imprime
 */
export default function TreatmentSheetButton({ patient, safetyData, ...props }) {
  const { user } = useAuth();
  const print = async (language) => {
    const tab = openPrintTab();
    try {
      const { treatmentSheet } = await import('./treatmentSheet');
      const known = describeAllergies({ ...safetyData, freeText: patient.allergies });
      const doc = treatmentSheet({ patient, name: getPatientFullName(patient), allergies: known.status === 'known' ? known.label : '', lines: treatmentLines(safetyData.ongoingMeds), doctor: await withPictures(user), language });
      if (!tab.show(doc, 'traitement.pdf')) toast.info('Fenêtre bloquée par le navigateur : le PDF a été téléchargé.');
      recordPatientAccess({ patientId: patient.id, action: 'PRINT', resourceType: 'Prescription' });
    } catch (error) {
      console.error('Feuille de traitement :', error);
      tab.close();
      toast.error("La feuille n'a pas pu être préparée");
    }
  };
  // La langue notée dans la fiche vient en premier.
  const languages = [...LANGUAGES].sort(([a], [b]) => (b === patient.langue) - (a === patient.langue));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={safetyData.isLoading || safetyData.dataUnavailable} {...props}><Printer /> Feuille pour le patient</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="max-w-56">
          Dans quelle langue ?
          <p className="text-xs font-normal text-muted-foreground">Matin, midi et soir sont traduits. Une autre posologie reste dans vos mots.</p>
        </DropdownMenuLabel>
        {languages.map(([id, label]) => <DropdownMenuItem key={id} translate="no" onSelect={() => print(id)}>{label}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
