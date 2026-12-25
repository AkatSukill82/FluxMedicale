import { useState } from 'react';
import { CircleCheck, Loader2, SearchCheck, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { checkPrices, insuranceProblems, isChecked } from './priceCheck';
import { formatCents } from './invoiceUtils';
import { useSpecialistRates } from './specialistRates';

function Verdict({ isGood, title, children }) {
  const Icon = isGood ? CircleCheck : TriangleAlert;
  return (
    <div className={cn('flex gap-3 rounded-2xl px-4 py-3 text-sm', isGood ? 'bg-green-50 text-green-950' : 'bg-amber-50 text-amber-950')}>
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-semibold">{title}</p>
        {children}
      </div>
    </div>
  );
}

/**
 * « Vérifier MyCareNet et le tarif » avant de créer une facture. Absent pour un eAttest.
 *
 * Une fois ouvert, le résultat suit chaque correction. MyCareNet n'est pas relié : la mutuelle n'est pas
 * interrogée, et l'écran le dit. Le jour où il le sera, sa réponse remplace le second encadré.
 *
 * @param {object[]} lines          voir checkPrices
 * @param {() => void} [onUseOfficial]  met les tarifs officiels à la place des prix encodés
 */
export default function InvoiceCheck({ type, patient, lines, situation, status, insured, date, isConventioned = true, onUseOfficial, onOpen }) {
  const [isOpen, setIsOpen] = useState(false);
  const { isReady } = useSpecialistRates({ enabled: isOpen });
  if (!isChecked(type)) return null;
  if (!isOpen) {
    return (
      <Button type="button" variant="outline" className="w-full sm:w-auto" disabled={!patient || lines.length === 0} onClick={() => { setIsOpen(true); onOpen?.(); }}>
        <SearchCheck /> Vérifier MyCareNet et le tarif
      </Button>
    );
  }
  if (!isReady) return <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Lecture des tarifs…</p>;
  if (!patient) return null;

  const prices = checkPrices(lines, { situation, date, birthDate: patient.birthDate, isConventioned });
  const problems = insuranceProblems({ patient, status, insured, date, isPreferential: !!situation.preferential });
  const canFix = onUseOfficial && prices.lines.some(({ verdict, official }) => verdict === 'wrong' && official !== null);
  return (
    <section aria-label="Vérification de la facture" aria-live="polite" className="space-y-2">
      <Verdict isGood={prices.isGood} title={prices.isGood ? 'Tarif : le prix est bon' : 'Tarif : à vérifier'}>
        <ul className="space-y-0.5">{prices.lines.map(({ text }, i) => <li key={i}>{text}</li>)}</ul>
        {prices.insurer > 0 && <p>La mutuelle rembourse {formatCents(prices.insurer)}, il reste {formatCents(prices.patient)} au patient.</p>}
        {canFix && <Button type="button" variant="outline" size="sm" className="mt-1" onClick={onUseOfficial}>Mettre le tarif officiel</Button>}
      </Verdict>
      <Verdict title="Assurance : pas confirmée par la mutuelle">
        <p>MyCareNet n&apos;est pas encore relié (simulé) : la mutuelle n&apos;a pas été interrogée.</p>
        {problems.length > 0
          ? <><p>Dans la fiche du patient :</p><ul className="list-disc space-y-0.5 pl-5">{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul></>
          : <p>Dans la fiche du patient, rien ne manque : numéro national, mutuelle et statut BIM.</p>}
      </Verdict>
    </section>
  );
}
