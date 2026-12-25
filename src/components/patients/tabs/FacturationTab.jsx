import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import InvoiceList from '../../facturation/InvoiceList';
import { formatCents, getPatientDue } from '../../facturation/invoiceUtils';
import { callSecretariat, isSecretariat } from '../../secretariat/secretariat';

const RECENT = 10;

/** Attestations du patient : ce qu'il doit encore, puis la liste. */
export default function FacturationTab({ patient, onNewBilling }) {
  const [showAll, setShowAll] = useState(false);
  const { user } = useAuth();
  const { data: invoices = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['invoices', patient.id],
    queryFn: async () => (isSecretariat(user) ? (await callSecretariat('invoices', { patient_id: patient.id })).invoices
      : base44.entities.Invoice.filter({ patient_id: patient.id }, '-invoice_date')),
    enabled: !!user,
  });
  const due = invoices.reduce((sum, invoice) => sum + getPatientDue(invoice), 0);

  if (isLoading) return <div className="flex justify-center p-6"><Loader2 className="animate-spin" /></div>;
  if (isError) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-red-50 px-4 py-3 text-red-800">
        <p className="flex-1">Les attestations n&apos;ont pas pu être lues.</p>
        <Button variant="outline" size="sm" onClick={() => refetch()}>Réessayer</Button>
      </div>
    );
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          {due > 0 ? `Le patient doit encore ${formatCents(due)}` : invoices.length > 0 ? 'Tout est payé' : 'Aucune attestation'}
        </h2>
        {onNewBilling && <Button variant="outline" size="sm" onClick={onNewBilling}><Plus /> Attestation sans consultation</Button>}
      </div>
      {invoices.length > 0 && <InvoiceList invoices={showAll ? invoices : invoices.slice(0, RECENT)} getPatient={() => patient} />}
      {!showAll && invoices.length > RECENT && (
        <Button variant="outline" onClick={() => setShowAll(true)}>Voir les {invoices.length} attestations</Button>
      )}
    </section>
  );
}
