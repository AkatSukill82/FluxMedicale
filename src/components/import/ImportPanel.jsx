import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { AlertTriangle, FileInput, History } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import ImportPreview from './ImportPreview';
import ImportResult from './ImportResult';
import { analyse, resetJob, stopImport, useImportJob } from './importJob';
import { Notice, plural } from './importUi';

const STATUS_LABELS = {
  Uploaded: 'Fichier déposé, non repris',
  Parsing: 'Non terminée',
  Validated: 'Non terminée',
  Matching: 'Non terminée',
  Importing: 'Non terminée',
  Completed: 'Terminée',
  Stopped: 'Arrêtée',
  Error: 'Interrompue par une erreur',
};
const UNFINISHED = ['Importing', 'Stopped', 'Error'];

/** Reprise des patients d'un autre logiciel : choisir, vérifier, reprendre. */
export default function ImportPanel() {
  const job = useImportJob();
  const queryClient = useQueryClient();
  const { data: sessions = [], isError } = useQuery({
    queryKey: ['import-sessions'],
    queryFn: () => base44.entities.ImportSession.list('-created_date', 5),
  });

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><FileInput className="h-5 w-5" /> Fichier de l'ancien logiciel</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {job.error && <Notice tone="alert" icon={AlertTriangle}>{job.error}</Notice>}
          {job.step === 'choose' && <Choose problems={job.problems} unfinished={UNFINISHED.includes(sessions[0]?.status)} />}
          {job.step === 'reading' && <Reading progress={job.progress} found={job.found} />}
          {job.step === 'preview' && <ImportPreview job={job} queryClient={queryClient} />}
          {job.step === 'writing' && <Writing job={job} />}
          {job.step === 'done' && <ImportResult job={job} queryClient={queryClient} />}
        </CardContent>
      </Card>

      {(isError || sessions.length > 0) && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><History className="h-5 w-5" /> Dernières reprises</CardTitle>
          </CardHeader>
          <CardContent>
            {isError ? <p className="text-sm text-muted-foreground">La liste n'a pas pu être chargée.</p> : (
              <ul className="space-y-2">
                {sessions.map((session) => <Session key={session.id} session={session} running={job.step === 'writing' && job.sessionId === session.id} />)}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Session({ session, running }) {
  const done = session.import_statistics || {};
  const created = done.imported_patients || 0;
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-2xl bg-secondary px-4 py-3 text-sm">
      <span className="font-medium">
        {session.created_date ? format(new Date(session.created_date), 'dd/MM/yyyy') : 'Sans date'}
        {session.source_software ? `, ${session.source_software}` : ''}
      </span>
      <span className="text-muted-foreground">
        {running ? 'En cours' : STATUS_LABELS[session.status] || session.status}
        {session.status !== 'Uploaded' && ` : ${plural(created, 'dossier créé', 'dossiers créés')}`}
        {done.errors > 0 && `, ${plural(done.errors, 'échec', 'échecs')}`}
      </span>
    </li>
  );
}

function Choose({ problems, unfinished }) {
  const [over, setOver] = React.useState(false);
  const input = React.useRef(null);
  const choose = (files) => { if (files.length) analyse([...files]); };
  return (
    <>
      <p className="text-sm text-muted-foreground">
        Dans votre ancien logiciel, demandez un export KMEHR de vos dossiers (SMF, PMF ou SumEHR), le format belge prévu pour changer de logiciel.
        S'il ne le propose pas, un export FHIR. À défaut, une liste de patients en CSV.
      </p>
      {unfinished && (
        <Notice>La dernière reprise n'est pas terminée. Choisissez à nouveau le même fichier : ce qui est déjà repris ne sera pas doublé.</Notice>
      )}
      {problems.map((problem, i) => (
        <Notice key={i} tone="alert" icon={AlertTriangle}>{problem.file && <strong>{problem.file} : </strong>}{problem.message}</Notice>
      ))}
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files); }}
        className={`flex flex-col items-center gap-3 rounded-2xl px-4 py-8 text-center transition-colors ${over ? 'bg-blush' : 'bg-secondary'}`}
      >
        {/* Pas de filtre d'extension : chaque logiciel a la sienne, c'est le contenu qui est vérifié */}
        <input
          ref={input} type="file" multiple className="sr-only" tabIndex={-1} aria-hidden="true"
          onChange={(e) => { choose(e.target.files); e.target.value = ''; }}
        />
        <Button type="button" onClick={() => input.current?.click()}>Choisir le fichier</Button>
        <p className="text-sm text-muted-foreground">Un ou plusieurs fichiers, ou une archive ZIP. Vous verrez tout avant de reprendre.</p>
      </div>
      <p className="text-sm text-muted-foreground">Le fichier est lu sur cet appareil et n'est pas conservé. Seuls les dossiers que vous reprenez sont enregistrés dans l'app.</p>
    </>
  );
}

function Reading({ progress, found }) {
  return (
    <div className="space-y-3" aria-live="polite">
      <p className="font-medium">Lecture du fichier : {Math.round(progress * 100)} %</p>
      <Progress value={progress * 100} aria-label="Lecture du fichier" />
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{plural(found, 'patient trouvé', 'patients trouvés')}</p>
        <Button type="button" variant="outline" onClick={resetJob}>Annuler</Button>
      </div>
    </div>
  );
}

function Writing({ job }) {
  const { result, toWrite, startedAt, startedWith, stopping } = job;
  const done = Math.max(0, (result?.done || 0) - startedWith);
  const minutes = done >= 10 ? Math.ceil(((Date.now() - startedAt) / done) * (toWrite - done) / 60_000) : null;
  return (
    <div className="space-y-3">
      <p className="font-medium" aria-live="polite">{done} sur {plural(toWrite, 'dossier', 'dossiers')}</p>
      <Progress value={toWrite ? (done / toWrite) * 100 : 0} aria-label="Avancement de la reprise" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {minutes ? `Encore ${plural(minutes, 'minute', 'minutes')} environ. ` : ''}
          Vous pouvez continuer à travailler dans l'app, mais gardez cette page ouverte.
        </p>
        <Button type="button" variant="outline" disabled={stopping} onClick={stopImport}>
          {stopping ? 'Fin des dossiers commencés…' : 'Arrêter'}
        </Button>
      </div>
      {result?.failed.length > 0 && <p className="text-sm text-muted-foreground">{plural(result.failed.length, 'échec', 'échecs')} jusqu'ici, à réessayer à la fin.</p>}
    </div>
  );
}
