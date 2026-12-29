import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Ellipsis, FolderOpen, FolderSearch, MessageCircleQuestion, Plus, Stethoscope, TrendingUp, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ask } from '@/components/ask';
import { base44 } from '@/api/base44Client';
import { useMedia } from '@/hooks/useMedia';
import { useMinWidth } from '@/hooks/useMinWidth';
import { glide } from '@/lib/motion';
import { PANES } from '@/lib/screens';
import { cn } from '@/lib/utils';
import { createPageUrl } from '@/utils';
import { offerRecordAssistant } from '../../agent/recordAssistant';
import EmptyState from '../../EmptyState';
import { LoadingRows } from '../../Loading';
import AddFile from '../../documents/AddFile';
import DocumentEditor from '../../documents/DocumentEditor';
import DocumentScanner from '../../documents/DocumentScanner';
import TemplateChooser from '../../documents/TemplateChooser';
import { useI18n } from '../../i18n/i18nContext';
import LabEvolution from '../../lab/LabEvolution';
import { shortDate } from '../../lab/LabCurve';
import { shownValue } from '../../lab/labData';
import LabResultForm from '../../lab/LabResultForm';
import { canDraw, MeasureDetails } from '../../measures/MeasuresPanel';
import { entriesOf } from '../../measures/measureSeries';
import { usePatientMeasures } from '../../measures/usePatientMeasures';
import VisitPanel, { VisitCard } from '../../visit/VisitPanel';
import { searchEntries } from './askRecord';
import { DetailHeader, Sheet } from './Detail';
import { LOOKS } from './look';
import PatientSide from './PatientSide';
import RecordAssistant from './RecordAssistant';
import RecordDetail from './RecordDetail';
import RecordList, { BackToList } from './RecordList';
import { useRecord } from './useRecord';

/** Un onglet qui ne montre qu'un genre de fiches. */
const ONLY = { labo: 'labo', docs: 'document' };
const EVERYTHING = { kind: 'all', year: 'all', search: '' };
const SCROLL = 'pane:min-h-0 pane:flex-1 pane:overflow-y-auto pane:[scrollbar-width:thin]';

/** Sur un écran étroit, une colonne à la fois : les boutons disent laquelle. */
function Switcher({ choices, value, onChange }) {
  return (
    <div role="group" aria-label="Partie affichée" className="flex min-w-0 flex-1 rounded-full bg-secondary p-1">
      {choices.map(([key, label]) => (
        <button
          key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}
          className={cn('min-h-10 min-w-0 flex-auto rounded-full px-3 text-sm leading-tight max-sm:px-2 font-medium text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11', value === key && 'bg-card text-foreground shadow-md')}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/**
 * Le dossier d'un patient sur une page : ce qu'on sait de lui à gauche, tout ce qui a été fait au milieu, et à droite ce
 * que l'on touche. Pendant une consultation, la droite sert à écrire et l'on relit le dossier au milieu. Une tablette
 * montre deux colonnes, un téléphone une seule.
 *
 * @param {'read' | 'labo' | 'docs' | 'write'} mode  onglet Dossier, Labo, Documents ou Consultation
 * @param {boolean} isHidden  un autre onglet est ouvert ; tout reste en place, la consultation commencée aussi
 * @param {React.ReactNode} writing  la consultation en cours, gardée tant qu'elle n'est pas finie
 * @param {(tab: string) => void} onOpenTab
 * @param {(isDirty: boolean) => void} onUnsaved  une saisie serait perdue en changeant d'onglet
 * @param {(chosen: object) => void} [onPrepare]  commence ou complète la consultation avec ce qui est coché dans la visite préparée
 */
export default function PatientRecord({
  patient, mode, isHidden, writing, safetyData, allergyInfo, currentUser, canEdit, onOpenTab, onRenew, onResume, onUnsaved, onAskAi, onPrepare,
}) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const isTablet = useMedia(PANES);
  const isWide = useMinWidth(mode === 'write' ? 1280 : 1024) && isTablet;
  const record = useRecord(patient.id);
  const measures = usePatientMeasures(patient.id);
  const [filter, setFilter] = useState(EVERYTHING);
  // Ce qui est ouvert : { type: 'entry', id }, { type: 'measure' | 'evolution', key }, { type: 'form', report },
  // { type: 'file' | 'templates' }, { type: 'visit' } ou { type: 'assistant' }.
  const [selection, setSelection] = useState(null);
  const [panel, setPanel] = useState('side');
  const [isWriting, setIsWriting] = useState(true); // téléphone : la saisie, ou le dossier
  const [mark, setMark] = useState('');
  const [editing, setEditing] = useState(null); // document ou modèle ouvert dans l'éditeur
  const [isScanning, setIsScanning] = useState(false);
  const [talk, setTalk] = useState([]);
  const isFormDirty = useRef(false);
  const noteForm = (isDirty) => { isFormDirty.current = isDirty; onUnsaved(isDirty); };

  const lastMode = useRef(mode);
  useEffect(() => {
    setSelection((now) => (mode === 'write' && !['form', 'file', 'templates'].includes(now?.type) ? now : null));
    if (ONLY[mode]) setPanel('list');
    else if (mode === 'read' && ONLY[lastMode.current]) setPanel('side');
    if (mode === 'write') setIsWriting(true);
    lastMode.current = mode;
  }, [mode]);

  const { entries, labs } = record;
  const visits = useMemo(() => entries.filter((e) => e.kind === 'consultation'), [entries]);
  const kind = ONLY[mode] || filter.kind;
  const years = useMemo(() => [...new Set(entries.filter((e) => e.day).map((e) => e.day.slice(0, 4)))], [entries]);
  const shown = useMemo(
    () => searchEntries(entries.filter((e) => (kind === 'all' || e.kind === kind) && (filter.year === 'all' || e.day.startsWith(filter.year))), filter.search),
    [entries, kind, filter],
  );

  const isKnown = selection && (selection.type !== 'entry' || entries.some((e) => e.id === selection.id))
    && (selection.type !== 'measure' || measures.rows.some((row) => row.key === selection.key));
  const { data: isExpected } = useQuery({
    queryKey: ['rendezvous', 'patient', patient.id],
    queryFn: () => base44.entities.RendezVous.filter({ patient_id: patient.id }, '-date', 50),
    select: (all) => all.some((rdv) => rdv.date === format(new Date(), 'yyyy-MM-dd') && (!rdv.medecin_assigne || rdv.medecin_assigne === currentUser?.email) && !['Annulé', 'Report', 'Reporté', 'Terminé'].includes(rdv.statut)),
  });
  // Sans choix, il y a déjà quelque chose à droite : la visite préparée quand le patient vient aujourd'hui chez ce médecin, sinon la fiche la plus récente.
  const first = mode === 'read' && filter === EVERYTHING && isExpected && onPrepare ? { type: 'visit' } : shown[0] && { type: 'entry', id: shown[0].id };
  const current = isKnown ? selection : (mode !== 'write' && isTablet && first) || null;
  const isForm = current?.type === 'form';
  const opened = current?.type === 'entry' ? entries.find((e) => e.id === current.id) : undefined;

  const choose = async (next) => {
    if (isFormDirty.current && !await ask({ title: 'Quitter sans enregistrer ?', text: current?.type === 'file' ? "Le fichier choisi n'est pas encore dans le dossier." : 'Le résultat commencé sera perdu.', confirm: 'Quitter', cancel: 'Continuer' })) return;
    noteForm(false);
    if (!isTablet && !current) listPlace.current = panel === 'list' ? document.querySelector('main')?.scrollTop ?? 0 : 0;
    setSelection(next);
    if (!next) return;
    if (mode === 'write' ? !isWide : !isTablet) setPanel('list');
    if (!isTablet) { setIsWriting(false); document.querySelector('main')?.scrollTo(0, 0); }
  };
  const openEntry = (id) => choose({ type: 'entry', id });
  const back = () => choose(null);

  // Téléphone : la fiche arrive de la droite et la liste revient de la gauche, là où on l'avait laissée.
  const middle = useRef(null);
  const listPlace = useRef(0);
  const isOnTop = !isTablet && !!current;
  const wasOnTop = useRef(isOnTop);
  useLayoutEffect(() => {
    if (wasOnTop.current === isOnTop) return;
    wasOnTop.current = isOnTop;
    if (isTablet) return;
    if (!isOnTop) document.querySelector('main')?.scrollTo(0, listPlace.current);
    glide(middle.current, { x: isOnTop ? 72 : -72, fade: true });
  }, [isOnTop, isTablet]);

  const showAssistant = useRef(null);
  useEffect(() => { showAssistant.current = () => { if (isHidden) onOpenTab('dossier'); choose({ type: 'assistant' }); }; });
  useEffect(() => offerRecordAssistant(() => showAssistant.current()), []);

  const phoneView = mode === 'write' && isWriting ? 'write' : panel === 'side' ? 'side' : current ? 'detail' : 'list';
  const isReadingInMiddle = mode === 'write' || !isTablet;
  const shows = {
    side: isWide || (isTablet ? panel === 'side' && !isForm : phoneView === 'side'),
    middle: isWide ? !isForm : isTablet ? panel === 'list' && !isForm : phoneView === 'list' || phoneView === 'detail',
    right: mode !== 'write' && isTablet,
    writing: mode === 'write' && (isTablet || phoneView === 'write'),
  };
  // Les colonnes grandissent ensemble avec l'écran.
  const columns = !isTablet || (isForm && !isWide) ? 'grid-cols-[minmax(0,1fr)]'
    : !isWide ? 'au-pli grid-cols-[minmax(18rem,1fr)_minmax(0,1.8fr)]'
      : isForm ? 'grid-cols-[minmax(17rem,1fr)_minmax(0,3.9fr)]'
        : mode === 'write' ? 'grid-cols-[16rem_19rem_minmax(0,1fr)] 2xl:grid-cols-[minmax(19rem,1fr)_minmax(24rem,1.3fr)_minmax(0,2.6fr)]'
          : 'grid-cols-[16rem_17rem_minmax(0,1fr)] xl:grid-cols-[minmax(17rem,1fr)_minmax(21rem,1.3fr)_minmax(0,2.6fr)]';

  const renderDetail = () => {
    if (!current) {
      if (record.isLoading) return <LoadingRows rows={5} hasTile={false} label="Chargement du dossier" className="rounded-xl bg-card p-4" />;
      if (shown.length < entries.length) return <EmptyState icon={FolderSearch} title="Rien à montrer avec ce choix" text="Changez le filtre ou les mots cherchés." className="pane:h-full" />;
      return (
        <EmptyState icon={FolderOpen} title="Ce dossier est encore vide" text="Consultations, labos, ordonnances et documents se rangent ici tout seuls." className="pane:h-full">
          {mode === 'read' && onPrepare && <Button onClick={() => onOpenTab('visite')}><Stethoscope /> Commencer une consultation</Button>}
        </EmptyState>
      );
    }
    if (current.type === 'visit') return <VisitPanel patient={patient} onOpen={openEntry} onStart={onPrepare} isWriting={mode === 'write'} />;
    if (current.type === 'assistant') {
      return (
        <RecordAssistant
          record={record} talk={talk} onTalk={setTalk} onClose={back} onAskAi={onAskAi} onOpen={openEntry} onOpenMeasure={choose}
          patient={patient} currentUser={currentUser} allergyInfo={allergyInfo} safetyData={safetyData}
          measures={[
            ...measures.rows.map((row) => ({ name: row.name, values: entriesOf(row).map((v) => ({ ...v, text: `${v.text} ${row.unit}`.trim() })), onShow: { type: 'measure', key: row.key } })),
            ...labs.series.map((s) => ({ name: s.name, values: [...s.values].reverse().map((v, i) => ({ id: `${v.reportId}-${i}`, date: v.date, text: `${shownValue(v)} ${v.unit || ''}`.trim() })), onShow: { type: 'evolution', key: s.key } })),
          ]}
        />
      );
    }
    if (current.type === 'form') {
      return (
        <LabResultForm
          key={current.report?.id} patientId={patient.id} series={labs.series} reports={labs.reports} report={current.report} onDirtyChange={noteForm}
          onClose={(saved) => { noteForm(false); setSelection(saved ? { type: 'entry', id: `labo:${saved.id}` } : null); }}
        />
      );
    }
    if (current.type === 'file') {
      return (
        <>
          <DetailHeader look="document" label="Document" title="Ajouter un fichier" />
          <Sheet><AddFile patientId={patient.id} onDirtyChange={noteForm} onAdded={(added) => { noteForm(false); setSelection({ type: 'entry', id: `document:${added.id}` }); }} onClose={back} /></Sheet>
        </>
      );
    }
    if (current.type === 'templates') return <><DetailHeader look="document" label="Document" title={t('docs.newDocument')} /><TemplateChooser onChoose={setEditing} /></>;
    if (current.type === 'evolution') {
      return <><DetailHeader look="labo" label="Labo" title="Évolution de chaque analyse" /><LabEvolution key={current.key} series={labs.series} reports={labs.reports} initialKey={current.key} /></>;
    }
    if (current.type === 'measure') {
      const row = measures.rows.find((r) => r.key === current.key);
      const [latest] = entriesOf(row);
      return (
        <>
          <DetailHeader look="mesure" label="Mesure" note={shortDate(latest.date)} title={<>{row.name} <span className="tabular">{latest.text} {row.unit}</span></>}>
            <Button variant="outline" size="sm" className="shrink-0" onClick={() => onOpenTab('suivi')}>Toutes les mesures</Button>
          </DetailHeader>
          <Sheet><MeasureDetails key={row.key} row={row} others={measures.rows.filter((r) => r !== row && canDraw(r))} mark={mark} onMark={setMark} /></Sheet>
        </>
      );
    }
    const at = shown.findIndex((e) => e.id === current.id);
    return (
      <RecordDetail
        key={current.id} entry={opened} sameDay={entries.filter((e) => opened.day && e.day === opened.day && e.id !== opened.id)} onOpen={openEntry} patient={patient} series={labs.series} currentUser={currentUser} canEdit={canEdit} onResume={onResume}
        measures={measures.rows} onOpenMeasure={(key) => choose({ type: 'measure', key })}
        onEditLab={() => choose({ type: 'form', report: opened.record })} onEditDocument={setEditing} visits={visits}
        steps={{ onNewer: at > 0 ? () => openEntry(shown[at - 1].id) : undefined, onOlder: at >= 0 && at < shown.length - 1 ? () => openEntry(shown[at + 1].id) : undefined }}
      />
    );
  };

  const isAssistant = current?.type === 'assistant';
  const isVisit = current?.type === 'visit';
  const visitCard = (className) => onPrepare && !ONLY[mode] && <VisitCard patient={patient} isOpen={isVisit} onOpen={() => choose({ type: 'visit' })} className={className} />;
  const canAsk = !isAssistant && !isForm && !isVisit;
  const assistantButton = (className) => canAsk && (
    <Button className={cn('z-20 shadow-xl', className)} onClick={() => choose({ type: 'assistant' })}><MessageCircleQuestion /> Assistant</Button>
  );
  const documentActions = mode === 'docs' && canEdit && (
    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
      <Button asChild size="sm" className="max-sm:[&_svg]:hidden"><Link to={createPageUrl(`Lettres?patient=${patient.id}&modele=simple`)}><Plus /> Écrire une lettre</Link></Button>
      <Button size="sm" variant="secondary" className="max-sm:[&_svg]:hidden" onClick={() => choose({ type: 'file' })}><Upload /> Ajouter un fichier</Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="ml-auto h-9 w-9 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11" aria-label="Autres façons d'ajouter un document"><Ellipsis /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => choose({ type: 'templates' })}>{t('docs.newDocument')}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setIsScanning(true)}>{t('docs.scanDocument')}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
  const labActions = mode === 'labo' && (
    <div className="flex shrink-0 flex-wrap gap-1.5">
      {canEdit && <Button size="sm" onClick={() => choose({ type: 'form' })}><Plus /> Encoder un résultat</Button>}
      {labs.series.length > 0 && <Button size="sm" variant={current?.type === 'evolution' ? 'default' : 'secondary'} aria-pressed={current?.type === 'evolution'} onClick={() => choose({ type: 'evolution' })}><TrendingUp /> Évolution</Button>}
    </div>
  );
  // Le fond prend la couleur de ce qui est ouvert. L'assistant et la saisie restent sur du blanc.
  const desk = isAssistant || isForm ? 'border bg-card' : opened ? LOOKS[opened.kind].desk : current?.type === 'measure' ? LOOKS.mesure.desk : current?.type === 'evolution' ? LOOKS.labo.desk : ['file', 'templates'].includes(current?.type) ? LOOKS.document.desk : 'bg-secondary';
  // L'assistant garde sa question en bas : lui seul remplit toute la hauteur.
  const detailClass = cn('flex flex-col', SCROLL, !isAssistant && 'pane:block');

  return (
    <div className={cn('grid gap-3 pane:h-full pane:min-h-[22rem] md:gap-4', isTablet && !isWide && !isForm ? 'grid-rows-[auto_minmax(0,1fr)]' : 'pane:grid-rows-[minmax(0,1fr)]', columns, isHidden && 'hidden')}>
      {!isWide && !isForm && <div className="flex items-center gap-2">
        <Switcher
          choices={[mode === 'write' && !isTablet && ['write', 'Écrire'], ['side', 'Résumé'], ['list', mode === 'labo' ? 'Labo' : mode === 'docs' ? 'Documents' : 'Consultations et labo']].filter(Boolean)}
          value={!isTablet && phoneView === 'write' ? 'write' : panel}
          onChange={(key) => { setIsWriting(key === 'write'); if (key !== 'write') { setPanel(key); if (!isTablet && key === panel && !isWriting) setSelection(null); } }}
        />
        {/* Sur téléphone, à côté des boutons : flottant, il cachait le texte. */}
        {!isTablet && phoneView !== 'write' && canAsk && (
          <Button size="icon" className="h-12 w-12 shrink-0" aria-label="Assistant" onClick={() => choose({ type: 'assistant' })}><MessageCircleQuestion /></Button>
        )}
      </div>}
      <section aria-label="Résumé du patient" className={cn('min-w-0', isTablet && !isWide && 'col-start-1 row-start-2', !shows.side && 'hidden')}>
        <div className="pane:h-full pane:overflow-y-auto pane:rounded-3xl pane:[scrollbar-width:thin]">
          {!isTablet && visitCard('mb-2.5')}
          <PatientSide
            patient={patient} safetyData={safetyData} currentUser={currentUser} canEdit={canEdit} measures={measures}
            openMeasure={current?.type === 'measure' ? current.key : undefined} onOpenMeasure={(key) => choose({ type: 'measure', key })} onOpenTab={onOpenTab} onRenew={onRenew}
          />
        </div>
      </section>
      <section ref={middle} aria-label="Tout le dossier" className={cn('relative flex min-w-0 flex-col', isTablet && !isWide && 'col-start-1 row-start-2', !shows.middle && 'hidden')}>
        {isReadingInMiddle && current
          ? <>{!isForm && !isAssistant && <div className="shrink-0 pb-1"><BackToList onBack={back} /></div>}<div className={cn(detailClass, 'rounded-3xl p-3', desk, isTablet && !isAssistant && 'pb-16')}>{renderDetail()}</div></>
          : <RecordList record={record} filter={filter} onFilter={(next) => { setFilter(next); if (!['assistant', 'form', 'file'].includes(selection?.type)) setSelection(null); }} years={years} shown={shown} selectedId={current?.id} onSelect={openEntry} only={ONLY[mode]} actions={labActions || documentActions || visitCard()} />}
        {mode === 'write' && isTablet && assistantButton('absolute bottom-2 right-2')}
      </section>
      {shows.right && (
        <section aria-label="Fiche ouverte" className={cn('relative flex min-w-0 flex-col overflow-hidden rounded-3xl transition-colors duration-200', desk, !isWide && !isForm && 'col-start-2 row-span-2 row-start-1')}>
          <div className={cn(detailClass, 'p-4 xl:p-5', !isAssistant && !isForm && !isVisit && 'pb-20 xl:pb-20')}>{renderDetail()}</div>
          {assistantButton('absolute bottom-4 right-4')}
        </section>
      )}
      <div className={cn('min-w-0 pane:min-h-0', isTablet && !isWide && 'col-start-2 row-span-2 row-start-1', !shows.writing && 'hidden')}>{writing}</div>
      {isScanning && <DocumentScanner isOpen patient={patient} onClose={() => setIsScanning(false)} />}
      {/* L'éditeur reste ouvert après l'enregistrement : signer et envoyer viennent ensuite. */}
      {editing && <DocumentEditor template={editing} patient={patient} onSaved={() => queryClient.invalidateQueries({ queryKey: ['documents', patient.id] })} onClose={() => setEditing(null)} />}
    </div>
  );
}
