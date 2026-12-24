import React, { useState } from 'react';
import { CheckCircle, Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { plainError } from '@/lib/plainError';
import {
  HELPER_DOWNLOAD, disableAutoRead, enableAutoRead, isWindows, useAutoReadStatus,
} from './eidHelper';

const HELP = {
  ABSENT: "Le programme ne répond pas. Ouvrez-le (une croix rose apparaît près de l'horloge), acceptez l'accès au réseau local si le navigateur le demande, puis réessayez.",
  REFUSE: "Ce site n'a pas été autorisé. Clic droit sur la croix rose près de l'horloge, « Oublier les sites autorisés », puis réessayez.",
};

/** Active l'ouverture du dossier dès qu'une carte entre dans le lecteur de ce poste. */
export default function AutoReadSetup() {
  const status = useAutoReadStatus();
  const [isEnabling, setIsEnabling] = useState(false);
  const [problem, setProblem] = useState(null);

  if (!isWindows()) {
    return (
      <p className="text-sm text-muted-foreground">
        L&apos;ouverture automatique existe pour Windows seulement. Sur cet appareil, cherchez le patient par son nom ou son NISS.
      </p>
    );
  }

  const enable = async () => {
    setIsEnabling(true);
    setProblem(null);
    try {
      await enableAutoRead();
    } catch (error) {
      setProblem(HELP[error.code] || plainError(error));
    } finally {
      setIsEnabling(false);
    }
  };

  if (status !== 'off') {
    return (
      <div className="space-y-3">
        <p className="flex items-start gap-2 text-sm">
          <CheckCircle className="mt-0.5 h-5 w-5 text-green-600" />
          {status === 'absent'
            ? "Activée sur ce poste, mais le programme n'est pas ouvert. Relancez « FluxMed-Lecteur-eID »."
            : status === 'refused' ? HELP.REFUSE
              : 'Activée sur ce poste : insérez une carte, le dossier s\'ouvre tout seul.'}
        </p>
        <div className="flex flex-wrap gap-2">
          {(status === 'absent' || status === 'refused') && (
            <Button onClick={enable} disabled={isEnabling}>{isEnabling && <Loader2 className="animate-spin" />} Réessayer</Button>
          )}
          {status === 'absent' && <Button asChild variant="outline"><a href={HELPER_DOWNLOAD} download><Download /> Télécharger</a></Button>}
          <Button variant="outline" onClick={disableAutoRead}>Désactiver ici</Button>
        </div>
        {problem && <p role="alert" className="text-sm text-red-700">{problem}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ol className="list-decimal space-y-3 pl-5 text-sm marker:font-semibold">
        <li>
          <a href={HELPER_DOWNLOAD} download className="inline-flex items-center gap-1.5 font-medium underline underline-offset-2">
            <Download className="h-4 w-4" /> Téléchargez le programme de lecture
          </a>
        </li>
        <li>
          Ouvrez-le. Windows peut dire que l&apos;éditeur est inconnu : touchez « Informations complémentaires », puis « Exécuter quand même ».
        </li>
        <li>Touchez « Activer » et acceptez la question de Windows.</li>
      </ol>
      <p className="rounded-lg bg-secondary p-3 text-sm">
        Prévenez le patient : en vous remettant sa carte, il accepte que son identité et son adresse soient reprises dans son
        dossier. La photo n&apos;est jamais lue. S&apos;il préfère ne pas la donner, cherchez-le par son nom.
      </p>
      <Button onClick={enable} disabled={isEnabling}>
        {isEnabling && <Loader2 className="animate-spin" />} {isEnabling ? 'Répondez à la question de Windows' : 'Activer'}
      </Button>
      {problem && <p role="alert" className="text-sm text-red-700">{problem}</p>}
    </div>
  );
}
