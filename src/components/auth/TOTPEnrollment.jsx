import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { CheckCircle, Copy, Download, Loader2, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { readSeance, saveSeance } from '@/lib/access';
import { plainError } from '@/lib/plainError';
import { LOCALE } from '@/i18n/language';

const EXPIRED = 410;
const call = async (payload) => {
  const { data } = await base44.functions.invoke('mfa', payload);
  if (data?.error) throw new Error(data.error);
  return data;
};

const Step = ({ number, title, children }) => (
  <li className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3">
    <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-blush font-semibold text-blue-900">{number}</span>
    <div className="space-y-1.5 pt-0.5"><p className="text-lg font-semibold leading-snug">{title}</p>{children}</div>
  </li>
);

const CodeInput = ({ className, ...props }) => (
  <Input placeholder="000000" autoComplete="one-time-code" className={`h-14 max-w-[15rem] text-center font-mono text-2xl tracking-[0.25em] ${className || ''}`} {...props} />
);

/**
 * Activation par code QR (TOTP, RFC 6238), sur un seul écran.
 *
 * Le secret vient du serveur, qui le garde chiffré ; il ne transite qu'une fois, ici. Le code QR est dessiné dans le
 * navigateur : le secret ne part vers aucun service d'images. Le serveur vérifie le premier code.
 *
 * @param {boolean} [requiresCurrentCode]  un téléphone est déjà relié : le serveur exige un de ses codes
 * @param {() => void} onActivated  le téléphone est relié ; les codes de secours s'affichent, une seule fois
 * @param {() => void} onComplete   la personne a gardé ses codes
 */
export default function TOTPEnrollment({ user, onActivated, onComplete, requiresCurrentCode = false }) {
  const [enrollment, setEnrollment] = useState(null); // { secret, url, image }
  const [needsProof, setNeedsProof] = useState(requiresCurrentCode);
  const [proof, setProof] = useState('');
  const [code, setCode] = useState('');
  const [backupCodes, setBackupCodes] = useState(null);
  const [isLoading, setIsLoading] = useState(!requiresCurrentCode);
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState(null);
  const latest = useRef(0); // chaque demande annule la précédente : seule la dernière compte

  const start = async (provenCode) => {
    const request = ++latest.current;
    const isStale = () => latest.current !== request;
    setIsLoading(true);
    try {
      const data = await call({ action: 'enroll_start', ...(provenCode && { current_code: provenCode }) });
      const image = await QRCode.toDataURL(data.otpauth_url, { width: 480, margin: 1, errorCorrectionLevel: 'M' });
      if (isStale()) return;
      setEnrollment({ secret: data.secret, url: data.otpauth_url, image });
      setNeedsProof(false);
    } catch (failure) {
      if (isStale()) return;
      const message = plainError(failure);
      setProof('');
      // Un téléphone a été relié entre-temps, dans un autre onglet.
      if (!provenCode && message === 'Code de vérification requis') setNeedsProof(true);
      else setError(message);
    } finally {
      if (!isStale()) setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!requiresCurrentCode) start();
    return () => { latest.current += 1; };
    // Une seule fois, à l'ouverture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const verify = async (event) => {
    event.preventDefault();
    if (code.length !== 6 || isVerifying) return;
    setIsVerifying(true);
    setError(null);
    try {
      const data = await call({ action: 'enroll_confirm', code, jeton: readSeance()?.jeton });
      if (data.valid !== true) throw new Error('Code invalide');
      // Les autres navigateurs devront donner le code ; celui-ci continue.
      saveSeance(data.seance, true);
      setBackupCodes(data.backup_codes || []);
      onActivated();
    } catch (failure) {
      setCode('');
      const isExpired = (failure?.status ?? failure?.response?.status) === EXPIRED;
      setError(isExpired && !requiresCurrentCode ? 'Ce code QR avait expiré. En voici un nouveau : scannez-le.' : plainError(failure));
      if (isExpired) {
        setEnrollment(null);
        if (requiresCurrentCode) setNeedsProof(true);
        else start();
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const download = () => {
    const content = `FluxMed : codes de secours\n${user?.email}\n${new Date().toLocaleString(LOCALE)}\n\n${backupCodes.join('\n')}\n`;
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain' }));
    Object.assign(document.createElement('a'), { href: url, download: 'fluxmed-codes-de-secours.txt' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const copySecret = async () => {
    try {
      await navigator.clipboard.writeText(enrollment.secret);
      toast.success('Clé copiée');
    } catch {
      toast.error('Copie impossible : sélectionnez la clé, puis copiez-la');
    }
  };

  const alert = error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-2.5 text-red-800">{error}</p>;

  if (backupCodes) {
    return (
      <section aria-labelledby="secours-titre" className="space-y-5 rounded-3xl border bg-card p-5 sm:p-7">
        <div className="flex items-center gap-4">
          <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-green-100 text-green-800"><CheckCircle className="h-6 w-6" /></span>
          <div>
            <h2 id="secours-titre" className="text-xl font-semibold">C&apos;est activé. Gardez ces codes de secours</h2>
            <p className="text-muted-foreground">Ils vous connectent si vous perdez votre téléphone. Chacun sert une fois. Ils ne seront plus jamais affichés.</p>
          </div>
        </div>
        <ul translate="no" className="grid grid-cols-2 gap-2 font-mono text-sm sm:text-base lg:grid-cols-5">
          {backupCodes.map((value) => <li key={value} className="rounded-xl bg-secondary py-2.5 text-center">{value}</li>)}
        </ul>
        <div className="grid gap-3 sm:flex sm:justify-end">
          <Button size="lg" variant="outline" onClick={download}><Download /> Télécharger les codes</Button>
          <Button size="lg" onClick={onComplete}><CheckCircle /> J&apos;ai gardé mes codes</Button>
        </div>
      </section>
    );
  }

  if (needsProof) {
    return (
      <form className="space-y-4 rounded-3xl border bg-card p-5 sm:p-7" onSubmit={(event) => { event.preventDefault(); setError(null); start(proof.trim().toUpperCase()); }}>
        <h2 className="text-xl font-semibold">D&apos;abord, un code de votre téléphone actuel</h2>
        <p className="text-muted-foreground">Téléphone perdu ? Entrez un code de secours. L&apos;ancien téléphone marche jusqu&apos;à la fin du changement.</p>
        {alert}
        <CodeInput value={proof} onChange={(event) => setProof(event.target.value)} aria-label="Code actuel ou code de secours" autoFocus className="max-w-sm tracking-widest" />
        <Button type="submit" size="lg" className="w-full max-w-sm" disabled={!proof.trim() || isLoading}>{isLoading && <Loader2 className="animate-spin" />} Continuer</Button>
      </form>
    );
  }

  return (
    <section aria-labelledby="qr-titre" className="grid grid-cols-1 gap-x-4 gap-y-5 rounded-3xl border bg-card p-3 md:min-h-[min(36rem,calc(100dvh-15rem))] md:grid-cols-2 md:grid-rows-[1fr_auto_auto_1fr]">
      <div className="px-3 pt-3 md:col-start-2 md:row-start-2 md:max-w-xl md:px-5 md:pt-0 xl:px-10">
        <h2 id="qr-titre" className="text-2xl font-semibold">Reliez votre téléphone</h2>
        <p className="mt-1 text-muted-foreground">À la connexion, FluxMed demandera un code de ce téléphone en plus de votre mot de passe.</p>
      </div>
      <div className="flex flex-col items-center justify-center gap-4 rounded-[1.25rem] bg-blush p-4 text-blue-900 md:col-start-1 md:row-span-4 md:row-start-1 md:p-6">
        <div className="flex aspect-square w-full max-w-[17rem] items-center justify-center 2xl:max-w-[21rem] rounded-2xl bg-papier p-3">
          {isLoading ? <Loader2 className="h-10 w-10 animate-spin" aria-label="Chargement du code QR" />
            : enrollment ? <img src={enrollment.image} alt="Code QR à scanner avec votre téléphone" className="h-full w-full" />
              : <Button variant="outline" onClick={() => { setError(null); start(); }}>Réessayer</Button>}
        </div>
        {enrollment && (
          <>
            <Button variant="outline" size="lg" asChild className="h-auto min-h-12 max-w-full whitespace-normal py-2 md:hidden"><a href={enrollment.url}><Smartphone /> Ouvrir mon application de codes</a></Button>
            <details className="w-full max-w-[17rem] text-center text-sm">
              <summary className="cursor-pointer rounded-full py-2 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Je ne peux pas scanner</summary>
              <p className="mt-1">Entrez cette clé dans l&apos;application :</p>
              <div className="mt-2 flex items-center gap-1 rounded-xl bg-white py-1 pl-3 pr-1">
                <code translate="no" className="min-w-0 flex-1 select-all break-all text-left">{enrollment.secret}</code>
                <Button variant="ghost" size="icon" aria-label="Copier la clé" onClick={copySecret}><Copy /></Button>
              </div>
            </details>
          </>
        )}
      </div>

      <form onSubmit={verify} className="flex flex-col gap-6 px-3 pb-4 md:col-start-2 md:row-start-3 md:max-w-xl md:px-5 md:pb-0 xl:px-10">
        <ol className="space-y-5">
          <Step number="1" title="Installez une application de codes">
            <p className="text-muted-foreground">Google Authenticator ou Microsoft Authenticator, par exemple. Elles sont gratuites.</p>
          </Step>
          <Step number="2" title="Scannez le code QR">
            <p className="text-muted-foreground">Dans l&apos;application, touchez « + », puis visez le carré.</p>
          </Step>
          <Step number="3" title="Entrez les 6 chiffres affichés">
            <CodeInput
              inputMode="numeric" maxLength={6} value={code} disabled={!enrollment} aria-label="Code à 6 chiffres"
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
            />
          </Step>
        </ol>
        {alert}
        <Button type="submit" size="lg" disabled={code.length !== 6 || isVerifying}>
          {isVerifying ? <Loader2 className="animate-spin" /> : <CheckCircle />} Activer
        </Button>
      </form>
    </section>
  );
}
