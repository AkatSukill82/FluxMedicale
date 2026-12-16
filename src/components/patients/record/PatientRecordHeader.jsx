import React from "react";
import { Button } from "@/components/ui/button";
import { ArrowLeft, AlertTriangle, Pill, CreditCard, Syringe, FileText } from "lucide-react";
import InsuranceChip from "./InsuranceChip";
import { patientDisplay } from "./patientDisplay";

export default function PatientRecordHeader({ patient, onBack, actions }) {
  const d = patientDisplay(patient);
  const sex = patient.gender === 'male' ? 'M' : patient.gender === 'female' ? 'F' : '—';
  const maskedNISS = d.niss ? `***-**-***-${d.niss.slice(-2)}` : '';

  return (
    <div className="bg-card border-b px-4 md:px-6 py-4 no-print">
      <div className="flex flex-col lg:flex-row lg:items-center gap-4">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button onClick={onBack} aria-label="Retour" className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-foreground flex-shrink-0">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="w-12 h-12 rounded-full bg-secondary flex items-center justify-center text-sm font-semibold flex-shrink-0">{d.initials}</span>
          <div className="min-w-0">
            <h2 className="text-xl md:text-2xl font-semibold tracking-tight truncate">{d.fullName}</h2>
            <p className="text-sm text-muted-foreground flex flex-wrap gap-x-2">
              {d.age !== null && <span>{d.age} ans</span>}
              {patient.birthDate && <span className="font-mono">{patient.birthDate}</span>}
              <span>{sex}</span>
              {maskedNISS && <span className="font-mono">{maskedNISS}</span>}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {actions.canPrescribe && (
            <Button onClick={actions.onPrescribe} className="gap-2"><Pill />Prescrire</Button>
          )}
          {actions.canBill && (
            <Button variant="outline" onClick={actions.onBill} className="gap-2"><CreditCard />Facturer</Button>
          )}
          <Button variant="outline" onClick={actions.onVaccinate} className="gap-2"><Syringe />Vacciner</Button>
          <Button variant="outline" onClick={actions.onDocument} className="gap-2"><FileText />Document</Button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {patient.allergies ? (
          <span className="inline-flex items-center gap-1.5 h-7 px-3 rounded-full bg-destructive-soft text-destructive text-xs font-medium max-w-full">
            <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="truncate">{patient.allergies}</span>
          </span>
        ) : (
          <span className="inline-flex items-center h-7 px-3 rounded-full bg-secondary text-muted-foreground text-xs">Aucune allergie connue</span>
        )}
        <InsuranceChip status={patient.insurance_status} mutuelle={patient.mutuelle} className="h-7" />
      </div>
    </div>
  );
}