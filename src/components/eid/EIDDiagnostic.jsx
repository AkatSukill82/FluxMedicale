import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle, Loader2, RefreshCw, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { plainError } from '@/lib/plainError';
import { WEB_EID_LINKS, getWebEidStatus } from './webEidService';

const LINK = 'font-medium text-primary underline underline-offset-2';

function Etape({ ok, titre, children }) {
  const Icon = ok ? CheckCircle : XCircle;
  return (
    <li className="flex gap-3 py-3">
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${ok ? 'text-green-600' : 'text-red-600'}`} aria-hidden="true" />
      <div className="text-sm">
        <p className="font-medium">{titre}</p>
        <p className="text-muted-foreground">{children}</p>
      </div>
    </li>
  );
}

/** Dit ce qui manque sur ce poste pour lire une carte eID, et où l'obtenir. */
export default function EIDDiagnostic() {
  const [etat, setEtat] = useState(null);

  const verifier = useCallback(async () => {
    setEtat(null);
    try {
      setEtat({ extension: true, application: true, ...(await getWebEidStatus()) });
    } catch (error) {
      setEtat({
        extension: error.code !== 'ERR_WEBEID_EXTENSION_UNAVAILABLE',
        application: false,
        message: plainError(error),
      });
    }
  }, []);

  useEffect(() => { verifier(); }, [verifier]);

  if (!etat) {
    return (
      <p role="status" className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Vérification de ce poste…
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <ul className="divide-y">
        <Etape ok={etat.extension} titre="Extension Web eID">
          {etat.extension ? `Active dans ce navigateur${etat.extension === true ? '' : ` (version ${etat.extension})`}.` : (
            <>À ajouter à <a className={LINK} href={WEB_EID_LINKS.chrome} target="_blank" rel="noopener noreferrer">Chrome ou Edge</a> ou à{' '}
              <a className={LINK} href={WEB_EID_LINKS.firefox} target="_blank" rel="noopener noreferrer">Firefox</a>, puis rechargez cette page.</>
          )}
        </Etape>
        <Etape ok={etat.application} titre="Application Web eID">
          {etat.application ? `Installée${etat.nativeApp ? ` (version ${etat.nativeApp})` : ''}.` : !etat.extension ? "Vérifiable une fois l'extension active." : (
            <>{etat.message} <a className={LINK} href={WEB_EID_LINKS.site} target="_blank" rel="noopener noreferrer">Télécharger Web eID</a></>
          )}
        </Etape>
      </ul>
      <p className="text-sm text-muted-foreground">
        Il faut aussi un lecteur de cartes et le{' '}
        <a className={LINK} href={WEB_EID_LINKS.middleware} target="_blank" rel="noopener noreferrer">logiciel eID belge</a>.
        La lecture ne demande pas de code PIN.
      </p>
      <Button variant="outline" size="sm" onClick={verifier}><RefreshCw /> Vérifier à nouveau</Button>
    </div>
  );
}
