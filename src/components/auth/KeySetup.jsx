import React, { useState } from 'react';
import { CheckCircle, Copy, KeyRound, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

const NAME = 'MFA_ENCRYPTION_KEY';

/** 32 octets tirés par ce navigateur. La clé ne part nulle part : l'administrateur la colle lui-même dans Base44. */
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');

const copy = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success('Copié');
  } catch {
    toast.error('Copie impossible : sélectionnez le texte, puis copiez-le');
  }
};

function CopyLine({ label, value }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-secondary py-1.5 pl-4 pr-1.5">
      <span className="w-14 shrink-0 text-sm text-muted-foreground">{label}</span>
      <code translate="no" className="min-w-0 flex-1 select-all break-all text-sm">{value}</code>
      <Button type="button" variant="ghost" size="icon" aria-label={`Copier : ${label}`} onClick={() => copy(value)}><Copy /></Button>
    </div>
  );
}

const Step = ({ number, children }) => (
  <li className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3">
    <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-blush font-semibold text-blue-900">{number}</span>
    <div className="space-y-2 pt-1">{children}</div>
  </li>
);

/**
 * Sans clé dans Base44, le serveur ne peut protéger aucun code : pas de code QR. L'administrateur l'ajoute une fois.
 *
 * @param {boolean} isLost     des codes étaient déjà activés : une nouvelle clé les rendrait inutilisables
 * @param {() => Promise<boolean>} onCheck  relit l'état ; vrai si la clé est arrivée
 */
export default function KeySetup({ isAdmin, isLost, onCheck }) {
  const [key] = useState(newKey);
  const [isChecking, setIsChecking] = useState(false);
  const [isMissing, setIsMissing] = useState(false);
  const check = async () => {
    setIsChecking(true);
    setIsMissing(!await onCheck());
    setIsChecking(false);
  };

  return (
    <section aria-labelledby="cle-titre" className="space-y-5 rounded-3xl border bg-card p-5 sm:p-7">
      <div className="flex items-center gap-4">
        <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-orange-100 text-orange-900"><KeyRound className="h-6 w-6" /></span>
        <div>
          <h2 id="cle-titre" className="text-xl font-semibold">{isAdmin ? 'Préparer le code QR' : "Le code QR n'est pas encore prêt"}</h2>
          <p className="text-muted-foreground">{isAdmin ? 'À faire une seule fois, pour toutes les personnes de FluxMed.' : "L'administrateur doit d'abord le préparer, sur cette même page."}</p>
        </div>
      </div>
      {isAdmin && (isLost ? (
        <p role="alert" className="rounded-2xl bg-orange-100 px-4 py-3 text-orange-900">
          {`Des codes sont déjà activés, mais la clé a disparu de Base44. Remettez l'ancienne valeur sous le nom ${NAME} : avec une nouvelle, ces codes ne marcheraient plus.`}
        </p>
      ) : (
        <ol className="grid gap-5 xl:grid-cols-[1fr_1.6fr_1fr] xl:gap-8">
          <Step number="1"><p>Dans Base44, ouvrez votre app, puis « Dashboard » et « Secrets ».</p></Step>
          <Step number="2">
            <p>Ajoutez un secret avec ce nom et cette valeur.</p>
            <CopyLine label="Nom" value={NAME} />
            <CopyLine label="Valeur" value={key} />
            <p className="text-sm text-muted-foreground">Gardez aussi une copie de la valeur en lieu sûr. Si elle change, les codes déjà activés ne marchent plus.</p>
          </Step>
          <Step number="3"><p>Publiez l&apos;app dans Base44, puis vérifiez ici. Le code QR apparaît.</p></Step>
        </ol>
      ))}
      {isMissing && <p role="alert" className="text-red-700">La clé n&apos;est pas encore là. Vérifiez le nom, publiez l&apos;app, puis réessayez.</p>}
      <Button size="lg" className="w-full sm:w-auto" disabled={isChecking} onClick={check}>
        {isChecking ? <Loader2 className="animate-spin" /> : <CheckCircle />} Vérifier
      </Button>
    </section>
  );
}
