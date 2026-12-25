import React, { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Banknote, CreditCard, Landmark, Pencil, QrCode, TriangleAlert, X } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { isSimulated } from '@/lib/integrationStatus';
import BillingTypeSelector from '../facturation/BillingTypeSelector';
import InvoiceCheck from '../facturation/InvoiceCheck';
import MemoCodeSelector from '../facturation/MemoCodeSelector';
import PayconiqQR from '../facturation/PayconiqQR';
import SituationChoices from '../facturation/SituationChoices';
import { formatCents } from '../facturation/invoiceUtils';
import { useSpecialistRates } from '../facturation/specialistRates';
import { hasForbiddenSupplement, priceLine, rateFactors, thirdPartyReason } from '../facturation/tarifs';
import { usePatientStatus } from '../facturation/usePatientStatus';
import { validateAllActs } from '../nomenclature/ActCompatibilityRules';
import NomenSearch from '../nomenclature/NomenSearch';
import { invoiceTotals, lineAmount } from './consultationPayload';
import { billingLine, knownSituation } from './usualBilling';

const THIRD_PARTY = {
  bim: 'Patient BIM : pour une consultation, le tiers payant est obligatoire.',
  distance: 'Consultation à distance : le tiers payant est obligatoire.',
};

export const PAYMENT_METHODS = [
  { value: 'CARD', label: 'Bancontact', icon: CreditCard },
  { value: 'CASH', label: 'Espèces', icon: Banknote },
  { value: 'BANK', label: 'Virement', icon: Landmark },
  { value: 'PAYCONIQ', label: 'QR de virement', icon: QrCode },
];

/** Une prestation : son nom, son prix, et de quoi changer l'un ou retirer l'autre. */
function ServiceRow({ code, conventioned, onChange, onRemove }) {
  const [isEditing, setIsEditing] = useState(false);
  const amount = lineAmount(code, conventioned);
  return (
    <li className="py-2.5">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="break-words font-medium">{code.title_fr}</p>
          <p className="tabular text-sm text-muted-foreground">
            {code.is_memo ? 'Frais fixe, non remboursé' : `Code ${code.code}, ${formatCents(Math.min(code.reimbursed || 0, amount))} remboursés`}
          </p>
          {code.rate_reason && <p className="text-sm text-muted-foreground">{code.rate_reason}</p>}
        </div>
        <span className="tabular font-semibold">{formatCents(amount)}</span>
        {!conventioned && !code.is_memo && (
          <Button variant="ghost" size="icon" aria-label={`Changer le prix de ${code.title_fr}`} aria-expanded={isEditing} onClick={() => setIsEditing(!isEditing)}><Pencil /></Button>
        )}
        <Button variant="ghost" size="icon" aria-label={`Retirer ${code.code}`} onClick={onRemove}><X /></Button>
      </div>
      {isEditing && !conventioned && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor={`honoraire-${code.id}`}>Honoraire en euros</Label>
            <Input
              id={`honoraire-${code.id}`} type="number" inputMode="decimal" min="0" step="0.01" autoFocus className="w-32"
              defaultValue={((code.custom_honorarium || 0) / 100).toFixed(2)}
              onChange={(e) => {
                const cents = Math.max(0, Math.round((Number.parseFloat(e.target.value) || 0) * 100));
                onChange({ custom_honorarium: cents, is_custom_price: cents !== code.original_honorarium });
              }}
            />
          </div>
          <Button onClick={() => setIsEditing(false)}>OK</Button>
          <Button variant="ghost" onClick={() => { onChange({ custom_honorarium: code.original_honorarium, is_custom_price: false }); setIsEditing(false); }}>
            Tarif officiel ({formatCents(code.original_honorarium)})
          </Button>
        </div>
      )}
    </li>
  );
}

/**
 * Ce que le patient paie. Tout est prêt d'avance : on n'ouvre cette partie que pour changer
 * quelque chose. Les réglages rares (tarif libre, tiers payant, frais fixes) sont repliés.
 *
 * @param {object} user  médecin dont l'attestation porte le nom
 * @param {boolean} [isForDoctor]  encodée par le secrétariat en son nom : ses habitudes ne se changent pas d'ici
 * @param {string} [date]  jour de la visite (AAAA-MM-JJ), qui décide du tarif ; aujourd'hui par défaut
 */
export default function BillingSection({
  patient, patientName, user, codes, setCodes, conventioned, setConventioned, type, setType,
  payment, setPayment, paymentReference, date, isForDoctor = false,
}) {
  const queryClient = useQueryClient();
  const services = codes.filter((c) => !c.is_memo);
  // Le serveur refuse au secrétariat un prix libre pour un médecin conventionné : le choix ne lui est pas proposé.
  const canSetPrices = !isForDoctor || user?.is_conventionne === false;
  const totals = invoiceTotals(codes, { conventioned, type });
  const remove = (id) => setCodes(codes.filter((c) => c.id !== id));

  // Le statut enregistré donne le tarif ; le choix du médecin, gardé avec les prestations, l'emporte.
  const { status, insured, isReady: isStatusReady } = usePatientStatus(patient, { doctorInami: user?.numero_inami, date });
  const { isReady: areRatesReady } = useSpecialistRates();
  const isReady = isStatusReady && areRatesReady;
  const situation = services.find((c) => c.situation?.isManual)?.situation || knownSituation(status);
  const price = (line, forSituation = situation) => priceLine(line, forSituation, { date, birthDate: patient?.birthDate });
  useEffect(() => {
    if (!isReady) return;
    const priced = codes.map((code) => price(code));
    if (JSON.stringify(priced) !== JSON.stringify(codes)) setCodes(priced);
  }, [isReady, status, codes, date]);

  // Le médecin garde la main : ces règles préviennent, elles n'empêchent pas d'enregistrer.
  const notices = [...new Set([...validateAllActs(services), ...services.map((c) => c.rate_check)])].filter(Boolean);
  if (services.some((c) => hasForbiddenSupplement(c, lineAmount(c, conventioned), date))) {
    notices.push('Patient BIM : aucun supplément n\'est permis au cabinet, même sans convention. Gardez le tarif officiel.');
  }
  const thirdPartyMissing = type !== 'EFACT' && thirdPartyReason(services);
  const balance = totals.total - totals.reimbursed;

  const current = services.map((c) => c.code);
  const isUsual = current.length > 0 && current.join() === (user?.prestations_habituelles || []).join()
    && user?.mode_paiement_habituel === payment;
  const usual = useMutation({
    mutationFn: (on) => base44.auth.updateMe({
      prestations_habituelles: on ? current : [],
      mode_paiement_habituel: payment,
    }),
    onSuccess: (_, on) => {
      queryClient.invalidateQueries({ queryKey: ['currentUser'] });
      toast.success(on ? 'Ce sera proposé à chaque consultation' : 'Plus rien ne sera proposé d\'office');
    },
    onError: () => toast.error("Le choix n'a pas pu être enregistré"),
  });

  return (
    <div className="space-y-4">
      <NomenSearch
        selectedCodes={codes}
        onSelect={(code) => !codes.some((c) => c.id === code.id) && setCodes([...codes, price(billingLine(code))])}
      />

      {codes.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucune prestation : aucune facture ne sera créée.</p>
      ) : (
        <>
          <ul className="divide-y border-y">
            {codes.map((code) => (
              <ServiceRow
                key={code.id} code={code} conventioned={conventioned} onRemove={() => remove(code.id)}
                onChange={(changes) => setCodes(codes.map((c) => (c.id === code.id ? { ...c, ...changes } : c)))}
              />
            ))}
          </ul>
          {services.length > 0 && (
            <SituationChoices
              patient={patient} situation={situation} status={status} factors={rateFactors(services.map((c) => c.code), date)} date={date}
              onChange={(changes) => setCodes(codes.map((code) => price(code, { ...situation, ...changes, isManual: true })))}
            />
          )}
          {notices.length > 0 && (
            <ul role="alert" className="space-y-1 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950">
              {notices.map((notice) => (
                <li key={notice} className="flex gap-2"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {notice}</li>
              ))}
            </ul>
          )}
          <div>
            <p className="text-lg font-semibold">Le patient paie {formatCents(totals.patient)}</p>
            {totals.reimbursed > 0 && (
              <p className="tabular text-sm text-muted-foreground">
                {totals.insurance > 0
                  ? `La mutuelle vous paie ${formatCents(totals.insurance)}.`
                  : `Sa mutuelle lui rembourse ${formatCents(totals.reimbursed)} : il lui reste ${formatCents(balance)}.`}
              </p>
            )}
            {thirdPartyMissing && (
              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-secondary px-4 py-3 text-sm">
                <span className="min-w-0 flex-1 basis-60">{THIRD_PARTY[thirdPartyMissing]} Le patient vous paie {formatCents(balance)}, la mutuelle le reste.</span>
                <Button variant="outline" onClick={() => setType('EFACT')}>Appliquer</Button>
              </p>
            )}
          </div>

          <InvoiceCheck
            type={type} patient={patient} situation={situation} status={status} insured={insured} date={date || format(new Date(), 'yyyy-MM-dd')} isConventioned={conventioned}
            lines={services.map((c) => ({ code: c.code, label: c.title_fr, price: lineAmount(c, conventioned) }))}
            onUseOfficial={() => setCodes(codes.map((c) => ({ ...c, custom_honorarium: c.original_honorarium, is_custom_price: false })))}
          />

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Mode de paiement">
            {PAYMENT_METHODS.map(({ value, label, icon: Icon }) => (
              <Button key={value} variant={payment === value ? 'default' : 'outline'} aria-pressed={payment === value} onClick={() => setPayment(value)}>
                <Icon /> {label}
              </Button>
            ))}
          </div>
          {payment === 'PAYCONIQ' && (
            <PayconiqQR
              amount={totals.patient} patientName={patientName} invoiceRef={paymentReference}
              doctorIBAN={user?.iban || ''} doctorName={user?.full_name || 'Dr.'}
              onPaymentConfirmed={() => setPayment('PAYCONIQ')}
            />
          )}

          {services.length > 0 && !isForDoctor && (
            <label className="flex cursor-pointer items-center gap-3 text-sm">
              <Checkbox checked={isUsual} disabled={usual.isPending} onCheckedChange={(on) => usual.mutate(!!on)} />
              Me proposer ceci d&apos;office à chaque consultation
            </label>
          )}
        </>
      )}

      <details className="border-t pt-3 text-sm">
        <summary className="cursor-pointer font-medium">{canSetPrices ? 'Tarif libre, tiers payant, frais fixes' : 'Tiers payant, frais fixes'}</summary>
        <div className="space-y-5 pt-4">
          {canSetPrices && <label className="flex cursor-pointer items-center gap-3">
            <Checkbox checked={!conventioned} onCheckedChange={(on) => setConventioned(!on)} />
            Tarif libre (non conventionné) : le prix de chaque prestation devient modifiable
          </label>}
          <BillingTypeSelector invoiceType={type} onTypeChange={setType} />
          <MemoCodeSelector
            selectedMemoCodes={codes.filter((c) => c.is_memo)}
            onSelect={(memo) => !codes.some((c) => c.id === memo.id) && setCodes([...codes, memo])}
            onRemove={remove}
          />
        </div>
      </details>

      {type !== 'PAPER' && isSimulated('myCareNet') && codes.length > 0 && (
        <p className="text-sm text-muted-foreground">
          MyCareNet n&apos;est pas encore relié : {type === 'EFACT'
            ? `réclamez vous-même ${formatCents(totals.insurance)} à la mutuelle.`
            : "remettez l'attestation papier au patient."}
        </p>
      )}
    </div>
  );
}
