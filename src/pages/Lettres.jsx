import React, { useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, isValid, parseISO } from 'date-fns';
import { Ellipsis, FileText, Loader2, Plus, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { ask } from '@/components/ask';
import { PERMISSIONS, usePermissions } from '@/components/auth/RBACGuard';
import { importWord } from '@/components/letters/importWord';
import { modelOf, modelsFor, reportOf } from '@/components/letters/models';
import { COLON } from '@/i18n/language';
import { tr } from '@/i18n/translate';
import { keepRecipients, keptRecipients } from '@/components/letters/recipients';
import { useLetterList, useMyMacros, useSenders } from '@/components/letters/useLetters';
import Page from '@/components/Page';
import PageHeader from '@/components/PageHeader';
import { vitalLines } from '@/components/measures/vitalLines';
import { useOfflinePatients } from '@/components/offline/useOfflineData';
import PatientPicker from '@/components/communication/PatientPicker';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { recordPatientAccess } from '@/lib/auditLog';
import { plainError } from '@/lib/plainError';
import { isMember } from '@/lib/practice';
import { createPageUrl } from '@/utils';
import { LoadingRows } from '@/components/Loading';
import EmptyState from '@/components/EmptyState';

const LetterView = React.lazy(() => import('@/components/letters/LetterView'));
const EMPTY = [];
const showDay = (value) => {
  const date = value ? parseISO(/Z|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`) : null;
  return date && isValid(date) ? format(date, 'dd/MM/yyyy') : '';
};
const isMine = (letter, user) => letter.created_by_id === user.id || letter.created_by === user.email;
const Waiting = () => <div className="flex h-full items-center justify-center"><Loader2 aria-label="Chargement" className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

/** Accueil des lettres : un modèle pour commencer, puis les lettres déjà écrites. */
function LettersHome({ user, rights, open }) {
  const queryClient = useQueryClient();
  const { data: letters = EMPTY, isLoading, isError, refetch } = useLetterList();
  const { data: patients = EMPTY, isLoading: arePatientsLoading } = useOfflinePatients('-created_date', 5000, { enabled: rights.records });
  const [waiting, setWaiting] = useState(() => keptRecipients('new').length);
  const file = useRef(null);
  const mine = letters.filter((l) => isMine(l, user));
  const shared = letters.filter((l) => !isMine(l, user));

  const importFile = async (event) => {
    const [chosen] = event.target.files;
    event.target.value = '';
    if (!chosen) return;
    try {
      const letter = await importWord(chosen);
      open({ lettre: letter.id });
    } catch (error) {
      toast.error("Le fichier n'a pas été ouvert", { description: plainError(error) });
    }
  };
  const remove = async (letter) => {
    if (!(await ask({ title: `Supprimer « ${letter.title} » ?`, text: letter.is_shared ? 'Vos collègues ne la verront plus non plus.' : 'Les copies gardées dans les dossiers restent.', confirm: 'Supprimer', danger: true }))) return;
    try {
      await base44.entities.Letter.delete(letter.id);
      queryClient.invalidateQueries({ queryKey: ['letters'] });
      toast.success('Lettre supprimée');
    } catch (error) {
      toast.error("La lettre n'a pas été supprimée", { description: plainError(error) });
    }
  };
  const row = (letter, isOwn) => (
    <li key={letter.id} className="flex items-center gap-1 pr-1.5">
      <button type="button" onClick={() => open(isOwn ? { lettre: letter.id } : { copie: letter.id })} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-2xl px-4 py-2 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        <FileText className="h-5 w-5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{letter.title}</span>
          <span className="tabular block text-sm text-muted-foreground">{showDay(letter.updated_date)}{isOwn && letter.is_shared && ', partagée avec le cabinet'}</span>
        </span>
      </button>
      {isOwn && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" aria-label={`Actions pour ${letter.title}`}><Ellipsis /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => open({ copie: letter.id })}>Faire une copie</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => remove(letter)} className="text-destructive">Supprimer</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  );

  return (
    <Page className="space-y-8 pb-8">
      <PageHeader title="Lettres">
        <Button type="button" variant="outline" onClick={() => file.current.click()}>Ouvrir un fichier Word</Button>
        <input ref={file} type="file" accept=".docx" hidden onChange={importFile} />
        <Button type="button" onClick={() => open({ modele: 'vierge' })}><Plus /> Nouvelle lettre</Button>
      </PageHeader>

      {waiting > 0 && (
        <p role="status" className="flex min-h-12 items-center gap-3 rounded-2xl bg-blush px-4">
          <Users className="h-5 w-5 shrink-0" />
          <span className="flex-1">{waiting > 1 ? `Lettre pour ${waiting} patients.` : 'Lettre pour 1 patient.'} Choisissez par quoi commencer.</span>
          <Button type="button" variant="ghost" size="icon" aria-label="Retirer ces destinataires" onClick={() => { keepRecipients('new', []); setWaiting(0); }}><X /></Button>
        </p>
      )}

      <section aria-labelledby="lettres-modeles" className="space-y-3">
        <h2 id="lettres-modeles" className="text-lg font-semibold">Partir d&apos;un modèle</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {modelsFor(rights).filter(({ key }) => key !== 'vierge').map((model) => (
            <li key={model.key}>
              <button type="button" onClick={() => open({ modele: model.key })} className="flex h-full min-h-[4.5rem] w-full flex-col justify-center rounded-2xl border bg-card px-4 py-3 text-left transition-colors hover:border-blush-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className="font-medium">{model.name}</span>
                <span className="text-sm text-muted-foreground">{model.hint}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {rights.records && !waiting && (
        <section aria-labelledby="lettres-patient" className="space-y-3">
          <h2 id="lettres-patient" className="text-lg font-semibold">Écrire dans un dossier</h2>
          <div className="max-w-md"><PatientPicker id="lettre-patient" patients={patients} isLoading={arePatientsLoading} value={null} onSelect={(patient) => patient && open({ patient: patient.id, modele: 'simple' })} /></div>
          <p className="text-sm text-muted-foreground">La lettre est gardée avec les documents du patient.</p>
        </section>
      )}

      <section aria-labelledby="lettres-miennes" className="space-y-3">
        <h2 id="lettres-miennes" className="text-lg font-semibold">Mes lettres</h2>
        {isLoading ? <LoadingRows rows={3} label="Chargement des lettres" className="rounded-2xl border p-2" />
          : isError ? <p role="alert" className="flex flex-wrap items-center gap-3">Vos lettres n&apos;ont pas pu être lues. <Button type="button" size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button></p>
            : mine.length === 0 ? <EmptyState icon={FileText} tone="creme" title="Pas encore de lettre" text="Vos lettres s'enregistrent ici, toutes seules, dès que vous écrivez." className="rounded-3xl bg-secondary/60" />
              : <ul className="divide-y rounded-2xl border bg-card">{mine.map((letter) => row(letter, true))}</ul>}
      </section>
      {shared.length > 0 && (
        <section aria-labelledby="lettres-cabinet" className="space-y-3">
          <h2 id="lettres-cabinet" className="text-lg font-semibold">Partagées par le cabinet</h2>
          <ul className="divide-y rounded-2xl border bg-card">{shared.map((letter) => row(letter, false))}</ul>
          <p className="text-sm text-muted-foreground">Vous en ouvrez une copie : l&apos;original ne change pas.</p>
        </section>
      )}
    </Page>
  );
}

/** Une consultation terminée, écrite dans le rapport. Null si elle ne peut pas être lue par cette personne. */
async function readReport(id, patientId) {
  const [[consultation], vitals] = await Promise.all([
    base44.entities.Consultation.filter({ id, patient_id: patientId }),
    base44.entities.VitalSigns.filter({ consultation_id: id, patient_id: patientId }, '-measured_at', 1),
  ]);
  if (!consultation || consultation.statut === 'Brouillon') return null;
  recordPatientAccess({ patientId, action: 'VIEW', resourceType: 'Consultation', resourceId: id });
  return reportOf(consultation, vitals.flatMap(vitalLines).map(([label, value]) => `${tr(label)}${COLON}${value}`).join('\n'));
}

/** Ce que l'adresse de la page demande d'ouvrir. */
async function readSource({ lettre, copie, document, patient, modele, consultation }, { user, doctors, rights }) {
  if (lettre || copie) {
    const [record] = await base44.entities.Letter.filter({ id: lettre || copie });
    if (!record) return null;
    const source = { kind: 'letter', title: record.title, html: record.content_html || '<p></p>', settings: record.settings || {} };
    if (lettre && isMine(record, user)) return { ...source, record };
    return { ...source, record: null, title: isMine(record, user) ? tr(`${record.title} (copie)`) : record.title, settings: { ...source.settings, medecin: undefined } };
  }
  if (document) {
    const [record] = await base44.entities.Document.filter({ id: document });
    if (!record) return null;
    recordPatientAccess({ patientId: record.patient_id, action: 'VIEW', resourceType: 'Document', resourceId: record.id });
    return {
      kind: 'document', record, patientId: record.patient_id, title: record.title, html: record.content_html || '<p></p>',
      settings: record.variables_snapshot?.mise_en_page || {}, isLocked: record.status !== 'DRAFT' || !isMine(record, user),
    };
  }
  const model = modelOf(modele);
  if (patient && rights.records) {
    const html = consultation && rights.medical ? await readReport(consultation, patient) : model.html;
    return html && { kind: 'document', record: null, patientId: patient, title: tr(model.title), html, settings: { medecin: doctors[0]?.id } };
  }
  return { kind: 'letter', record: null, title: tr(model.title), html: model.html, settings: {} };
}

/** Une lettre ouverte. La première lecture suffit : ensuite, c'est l'écran qui fait foi. */
function OpenLetter({ initial, user, rights, onCreated, onReuse, onBack }) {
  const params = useRef(initial).current;
  const { doctors, isLoading, isError } = useSenders(user);
  const macros = useMyMacros(user);
  const { data: source, error, refetch } = useQuery({
    queryKey: ['letter-open', params],
    queryFn: () => readSource(params, { user, doctors, rights }),
    enabled: !isLoading,
    staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  if (error || source === null) {
    return (
      <div role="alert" className="mx-auto max-w-lg space-y-4 px-4 py-10">
        <p>{error ? `La lettre n'a pas pu être lue. ${plainError(error)}` : "Cette lettre n'existe plus, ou elle n'est pas partagée avec vous."}</p>
        <div className="flex gap-3">{error && <Button type="button" onClick={() => refetch()}>Réessayer</Button>}<Button type="button" variant="outline" onClick={onBack}>Retour aux lettres</Button></div>
      </div>
    );
  }
  if (!source) return <Waiting />;
  return (
    <React.Suspense fallback={<Waiting />}>
      {isError && <p role="alert" className="bg-amber-50 px-4 py-2 text-sm text-amber-900">Les coordonnées de vos collègues n&apos;ont pas pu être lues.</p>}
      <LetterView source={source} user={user} doctors={doctors} rights={rights} myMacros={macros} onCreated={(id) => onCreated(source, id)} onReuse={(letter) => onReuse(source, letter)} onBack={() => onBack(source)} />
    </React.Suspense>
  );
}

export default function Lettres() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  const { hasPermission } = usePermissions(user);
  // Une lettre neuve reçoit son adresse au premier enregistrement, sans se rouvrir.
  const same = useRef(null);
  if (!user) return <Waiting />;

  const wanted = Object.fromEntries(['lettre', 'copie', 'document', 'patient', 'modele', 'consultation'].map((name) => [name, params.get(name)]).filter(([, value]) => value));
  const address = JSON.stringify(wanted);
  const rights = {
    // Une infirmière lit le dossier, mais ne signe ni certificat ni rapport.
    medical: hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA), billing: hasPermission(PERMISSIONS.VIEW_INVOICES), exports: hasPermission(PERMISSIONS.EXPORT_DATA),
    records: hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA), shares: isMember(user),
  };
  if (address === '{}') return <LettersHome user={user} rights={rights} open={(next) => setParams(next)} />;

  const key = same.current?.address === address ? same.current.key : address;
  const onCreated = ({ kind, patientId }, id) => {
    const next = kind === 'document' ? { document: id, patient: patientId } : { lettre: id };
    same.current = { address: JSON.stringify(Object.fromEntries(['lettre', 'document', 'patient'].map((name) => [name, next[name]]).filter(([, value]) => value))), key };
    setParams(next, { replace: true });
  };
  const onReuse = async ({ patientId }, letter) => {
    try {
      const created = await base44.entities.Document.create({
        patient_id: patientId, type: 'LETTER', status: 'DRAFT', tags: ['lettre'], created_by: user.email,
        title: letter.title, content_html: letter.html, variables_snapshot: { mise_en_page: { ...letter.settings, medecin: user.id } },
      });
      setParams({ document: created.id, patient: patientId });
    } catch (error) {
      toast.error("La nouvelle lettre n'a pas été créée", { description: plainError(error) });
    }
  };
  // La lettre d'un patient se referme sur son dossier.
  const onBack = (source) => (source?.patientId ? navigate(createPageUrl(`Patients?patient=${source.patientId}`)) : setParams({}));

  return <OpenLetter key={key} initial={wanted} user={user} rights={rights} onCreated={onCreated} onReuse={onReuse} onBack={onBack} />;
}
