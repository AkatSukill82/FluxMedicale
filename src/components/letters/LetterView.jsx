import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useEditor } from '@tiptap/react';
import { ArrowLeft, ChevronLeft, ChevronRight, Ellipsis, Printer, Users, ZoomIn, ZoomOut } from 'lucide-react';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import EHealthBoxSender from '@/components/ehealth/EHealthBoxSender';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { recordPatientsExport } from '@/lib/auditLog';
import { withPictures } from '@/lib/paperPictures';
import { plainError } from '@/lib/plainError';
import { cn } from '@/lib/utils';
import { createPageUrl } from '@/utils';
import { fetchAll } from '../gdpr/fetchAll';
import { downloadDocx } from './docx';
import { letterExtensions } from './extensions';
import LetterSheet, { useFit, ZOOMS } from './LetterSheet';
import { pageBox } from './letterStyle';
import MacroMenu from './MacroMenu';
import { byName, isOwnMacro, MACROS, missingValues, needsOf, needsPatient, OWN, patientFullName, SIGNATURE, valueOf } from './macros';
import { readMergeData } from './mergeData';
import { hasBlanks } from './models';
import PageSettingsDialog from './PageSettingsDialog';
import { MAX_LETTER_SIZE, pictureFrom } from './picture';
import PrintDialog from './PrintDialog';
import { keepRecipients, keptRecipients } from './recipients';
import RecipientsDialog from './RecipientsDialog';
import SearchBar from './SearchBar';
import Toolbar from './Toolbar';
import { signatureImage } from './render';
import { useAutosave, useWithPictures } from './useLetters';
import { usePages } from './usePages';

const UNTITLED = 'Sans titre';
const EMPTY = [];
const BLANKS = 'des « … » à compléter dans le texte';

/** Macros du texte, chacune une fois. */
const macrosOf = (doc) => {
  const found = new Map();
  doc.descendants((node) => { if (node.type.name === 'macro') found.set(node.attrs.key, node.attrs.label); });
  return [...found].map(([key, label]) => ({ key, label }));
};

/** Dans un dossier, le texte enregistré montre les valeurs du patient, et non le nom des macros. */
const withValues = (html, show) => {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  parsed.querySelectorAll('[data-macro]').forEach((chip) => { chip.textContent = show(chip.dataset.macro, chip.dataset.nom).text; });
  return parsed.body.innerHTML;
};

/** Toute la patientèle quand on écrit à un groupe, une seule fiche pour une seule lettre. */
function usePatients(ids, needsAll) {
  const isAll = needsAll || ids.length > 1;
  const query = useQuery({
    queryKey: ['letter-patients', isAll ? 'all' : ids],
    queryFn: async () => {
      const { records, complete } = await fetchAll('Patient', isAll ? {} : { id: ids[0] });
      if (!complete) throw new Error('Lecture incomplète');
      return records;
    },
    enabled: isAll || ids.length === 1,
    staleTime: 2 * 60_000,
  });
  const recipients = useMemo(() => {
    const byId = new Map((query.data || EMPTY).map((p) => [p.id, p]));
    return ids.map((id) => byId.get(id)).filter(Boolean).sort(byName);
  }, [query.data, ids]);
  return { ...query, everyone: query.data || EMPTY, recipients };
}

const STATUS = { idle: '', dirty: 'Enregistrement…', saving: 'Enregistrement…', saved: 'Enregistré', error: 'Pas enregistré', conflict: 'Pas enregistré' };

/**
 * Écriture d'une lettre.
 *
 * @param {object} source
 * @param {'letter'|'document'} source.kind  `document` : lettre d'un patient, gardée dans son dossier
 * @param {object|null} source.record        ce qui est déjà enregistré
 * @param {boolean} [source.isForeign]       texte qui ne vient pas de cet éditeur
 * @param {boolean} [source.isLocked]        lettre déjà partie, ou écrite par quelqu'un d'autre
 */
export default function LetterView({ source, user, doctors, rights, myMacros, onCreated, onReuse, onBack }) {
  const { kind, record, isLocked } = source;
  const isDocument = kind === 'document';
  const [title, setTitle] = useState(source.title);
  const [settings, setSettings] = useState(source.settings || {});
  const [isShared, setIsShared] = useState(!!record?.is_shared);
  const [ids, setIds] = useState(() => (source.patientId ? [source.patientId] : keptRecipients(record?.id || 'new')));
  const [at, setAt] = useState(0); // destinataire affiché
  const [macros, setMacros] = useState(EMPTY);
  const [words, setWords] = useState(0);
  const [panel, setPanel] = useState(null); // 'recipients', 'print', 'send', 'page', 'search'
  const [zoomChoice, setZoomChoice] = useState(null);
  const { own, save: saveOwn } = myMacros;

  const patients = usePatients(ids, panel === 'recipients');
  const { recipients } = patients;
  const patient = recipients[Math.min(at, recipients.length - 1)] || null;
  // Un médecin choisi puis parti du cabinet n'est pas remplacé en silence par un autre.
  const doctor = useWithPictures((settings.medecin ? doctors.find((d) => d.id === settings.medecin) : doctors[0]) || null);

  const autosave = useAutosave({
    entity: isDocument ? 'Document' : 'Letter',
    record,
    base: isDocument ? { patient_id: source.patientId, type: 'LETTER', status: 'DRAFT', tags: ['lettre'], created_by: user.email, title, variables_snapshot: { mise_en_page: settings } } : { title, settings },
    onCreated: (id) => { if (!isDocument) keepRecipients(id, ids); onCreated(id); },
  });

  // Aperçu : les données du patient affiché, pour les macros de la lettre.
  const keys = useMemo(() => macros.map(({ key }) => key), [macros]);
  const needs = useMemo(() => needsOf(keys, { medical: rights.medical, billing: rights.billing }), [keys, rights.medical, rights.billing]);
  const { data: extra } = useQuery({
    queryKey: ['letter-preview', patient?.id, needs],
    queryFn: async () => (await readMergeData(needs, [patient])).get(patient.id),
    enabled: !!patient && needs.length > 0,
    staleTime: 60_000,
  });
  const context = useMemo(() => ({ patient, doctor, own, today: new Date(), data: extra }), [patient, doctor, own, extra]);
  const show = useCallback((key, label) => {
    if (isOwnMacro(key)) {
      const macro = own.find((m) => OWN + m.id === key);
      return macro?.text ? { text: macro.text, state: 'valeur' } : { text: macro?.name || label, state: macro ? 'nom' : 'manque' };
    }
    if (key === SIGNATURE) return doctor?.signature ? { image: () => signatureImage(doctor.signature), state: 'valeur' } : { text: label, state: 'nom' };
    const text = valueOf(key, context);
    if (text) return { text, state: 'valeur' };
    const isWaiting = needsPatient([key]) ? !patient || (MACROS[key].needs && !extra) : !doctor;
    return { text: label, state: isWaiting ? 'nom' : 'manque' };
  }, [context, own, patient, doctor, extra]);
  const latest = useRef(null);
  latest.current = { show, settings, change: autosave.change, isDocument };

  const readHtml = useCallback((editor) => {
    const html = editor.getHTML();
    if (html.length > MAX_LETTER_SIZE) throw new Error('Cette lettre est trop lourde. Retirez une image.');
    return latest.current.isDocument ? withValues(html, latest.current.show) : html;
  }, []);

  const addPicture = async (editor, file, position) => {
    try {
      const attrs = await pictureFrom(file, pageBox(latest.current.settings));
      const chain = editor.chain().focus();
      (typeof position === 'number' ? chain.insertContentAt(position, { type: 'image', attrs }) : chain.insertPicture(attrs)).run();
    } catch (error) {
      toast.error("L'image n'a pas été ajoutée", { description: plainError(error) });
    }
  };
  const editorRef = useRef(null);
  const editor = useEditor({
    extensions: useMemo(() => letterExtensions(), []),
    content: source.html,
    editable: !isLocked,
    parseOptions: { preserveWhitespace: source.isForeign ? true : 'full' },
    enableInputRules: ['bulletList', 'orderedList'],
    editorProps: {
      attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Texte de la lettre', spellcheck: 'true' },
      handlePaste: (view, event) => {
        const files = [...(event.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
        // Word met aussi une image de son texte dans le presse-papiers.
        if (!files.length || event.clipboardData.getData('text/html')) return false;
        files.forEach((file) => addPicture(editorRef.current, file));
        return true;
      },
      handleDrop: (view, event, slice, moved) => {
        const files = [...(event.dataTransfer?.files || [])].filter((f) => f.type.startsWith('image/'));
        if (moved || !files.length) return false;
        event.preventDefault();
        const position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        files.forEach((file) => addPicture(editorRef.current, file, position));
        return true;
      },
    },
    onUpdate: ({ editor: now }) => {
      const found = macrosOf(now.state.doc);
      setMacros((known) => (JSON.stringify(known) === JSON.stringify(found) ? known : found));
      setWords(countWords(now));
      latest.current.change({ content_html: () => readHtml(now) });
    },
  });
  editorRef.current = editor;

  const { ref: viewport, fit, isPaper } = useFit(settings);
  const pages = usePages({ editor, settings, doctor, show, isPaper });
  const zoom = zoomChoice ?? fit;
  useEffect(() => {
    if (!editor) return;
    setMacros(macrosOf(editor.state.doc));
    setWords(countWords(editor));
  }, [editor]);
  useEffect(() => { editor?.commands.showMacros(show); }, [editor, show]);

  const changeTitle = (value) => { setTitle(value); autosave.change({ title: value.trim() || UNTITLED }); };
  const changeSettings = (next) => { setSettings(next); autosave.change(isDocument ? { variables_snapshot: { mise_en_page: next } } : { settings: next }); };
  const changeIds = (next) => { setIds(next); setAt(0); keepRecipients(autosave.getId() || 'new', next); };
  const share = async (value) => {
    if (value && !(await ask({ title: 'Partager avec le cabinet ?', text: 'Vos collègues pourront la lire et en faire une copie. Vérifiez qu’elle ne cite aucun patient.', confirm: 'Partager' }))) return;
    setIsShared(value);
    autosave.change({ is_shared: value });
  };

  const word = async () => {
    const chosen = recipients.length ? recipients : [null];
    try {
      const data = needs.length && recipients.length ? await readMergeData(needs, recipients) : new Map();
      const signed = await withPictures(doctor);
      const contexts = chosen.map((p) => ({ ...context, doctor: signed, patient: p, data: p && data.get(p.id) }));
      const missing = recipients.length ? missingValues(macros, contexts.map((c) => ({ id: c.patient.id, context: c }))) : [];
      const items = [...missing.map((m) => m.label), ...(hasBlanks(editor.getHTML()) ? [BLANKS] : [])];
      if (items.length && !(await ask({ title: 'Il reste des vides dans la lettre', items, confirm: 'Télécharger quand même' }))) return;
      if (recipients.length && !(await recordPatientsExport(recipients.map((p) => p.id), { action: 'LETTERS_WORD', details: `${recipients.length} dans un fichier Word` }))) {
        throw new Error("Le téléchargement n'a pas pu être noté dans l'historique des dossiers.");
      }
      await downloadDocx({ json: editor.getJSON(), contexts, settings, title });
    } catch (error) {
      toast.error("Le fichier Word n'a pas été créé", { description: plainError(error) });
    }
  };

  /** Le même texte que sur le papier, relu dans le dossier juste avant l'envoi. */
  const makePdf = async () => {
    const [{ letterPdf }, data, signed] = await Promise.all([import('./letterPdf'), needs.length ? readMergeData(needs, [patient]) : new Map(), withPictures(doctor)]);
    return letterPdf({ html: editor.getHTML(), settings, title: title.trim() || UNTITLED, context: { ...context, doctor: signed, data: data.get(patient.id) } });
  };
  const leftEmpty = () => {
    const missing = missingValues(macros, [{ id: patient.id, context }]).map(({ label }) => label.toLowerCase());
    return [...missing, ...(hasBlanks(editor.getHTML()) ? [BLANKS] : [])].join(', ');
  };

  const openSend = async () => {
    if (!isLocked) await autosave.flush();
    setPanel('send');
  };
  const openPrint = async () => {
    if (!isLocked) await autosave.flush();
    setPanel('print');
  };
  const onKeyDown = (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const action = { s: () => autosave.flush(), p: openPrint, f: () => setPanel('search') }[event.key.toLowerCase()];
    if (!action || ['print', 'send', 'recipients'].includes(panel)) return;
    event.preventDefault();
    action();
  };
  const leave = async () => {
    if (await autosave.flush() || await ask({ title: 'Quitter sans enregistrer ?', text: autosave.error || 'Vos derniers changements seront perdus.', confirm: 'Quitter', danger: true })) onBack();
  };
  const zoomBy = (way) => {
    const next = way > 0 ? ZOOMS.find((z) => z > zoom + 0.01) : [...ZOOMS].reverse().find((z) => z < zoom - 0.01);
    if (next) setZoomChoice(next);
  };

  if (!editor) return null;
  const isReady = !ids.length || recipients.length > 0;
  const canWord = !recipients.length || rights.exports;
  const step = (way) => setAt((now) => (Math.min(now, recipients.length - 1) + way + recipients.length) % recipients.length);

  return (
    <div data-full className="flex h-full min-w-0 flex-col" onKeyDown={onKeyDown}>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b bg-card px-2 py-1.5 lg:px-4">
        <Button type="button" variant="ghost" size="icon" aria-label="Retour" onClick={leave}><ArrowLeft /></Button>
        <input
          aria-label="Nom de la lettre" value={title} disabled={isLocked} maxLength={120} onChange={(e) => changeTitle(e.target.value)}
          className="h-10 min-w-0 flex-1 basis-24 rounded-xl border border-transparent bg-transparent px-2 sm:basis-40 text-lg font-semibold hover:border-input focus-visible:border-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:hover:border-transparent"
        />
        <span role="status" title={autosave.error} className={cn('hidden shrink-0 px-1 text-sm sm:inline', ['error', 'conflict'].includes(autosave.status) ? 'font-medium text-destructive' : 'text-muted-foreground')}>{isLocked ? 'Lecture seule' : STATUS[autosave.status]}</span>
        {isDocument
          ? patient && <Link to={createPageUrl(`Patients?patient=${patient.id}`)} className="max-w-48 truncate rounded-xl px-3 py-2 text-sm font-medium hover:bg-accent max-sm:order-last max-sm:ml-12 max-sm:max-w-[calc(100%-3.5rem)]">{patientFullName(patient)}</Link>
          : <Button type="button" variant="outline" size="sm" className="shrink-0" aria-label={ids.length ? `Destinataires : ${ids.length}` : 'Destinataires'} onClick={() => setPanel('recipients')}><Users /> <span className={cn('tabular sm:hidden', !ids.length && 'hidden')}>{ids.length}</span><span className="hidden sm:inline">{ids.length === 0 ? 'Destinataires' : ids.length === 1 ? '1 destinataire' : `${ids.length} destinataires`}</span></Button>}
        <Button type="button" size="sm" className="shrink-0" aria-label="Imprimer" disabled={!isReady} onClick={openPrint}><Printer /> <span className="hidden sm:inline">Imprimer</span></Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" aria-label="Autres actions"><Ellipsis /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            {!isLocked && <DropdownMenuItem onSelect={() => setPanel('page')}>Mise en page</DropdownMenuItem>}
            {rights.medical && recipients.length === 1 && <DropdownMenuItem onSelect={openSend}>Envoyer par eHealthBox</DropdownMenuItem>}
            {canWord && <DropdownMenuItem disabled={!isReady} onSelect={word}>Télécharger en Word</DropdownMenuItem>}
            {!isDocument && rights.shares && (
              <><DropdownMenuSeparator /><DropdownMenuCheckboxItem checked={isShared} onSelect={() => share(!isShared)}>Partagée avec le cabinet</DropdownMenuCheckboxItem></>
            )}
            {isLocked && rights.records && <DropdownMenuItem onSelect={() => onReuse({ html: editor.getHTML(), title, settings })}>Reprendre dans une nouvelle lettre</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      {autosave.status === 'conflict' && (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-b bg-amber-50 px-4 py-2 text-sm text-amber-900">
          <p className="flex-1 basis-60">Cette lettre a été changée sur un autre appareil. Vos derniers mots ne sont pas enregistrés.</p>
          <Button type="button" size="sm" variant="outline" onClick={() => window.location.reload()}>Voir l&apos;autre version</Button>
          <Button type="button" size="sm" onClick={() => autosave.flush({ force: true })}>Garder la mienne</Button>
        </div>
      )}
      {autosave.status === 'error' && (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-b bg-red-50 px-4 py-2 text-sm text-red-900">
          <p className="flex-1 basis-60">La lettre n&apos;est pas enregistrée. {autosave.error}</p>
          <Button type="button" size="sm" variant="outline" onClick={() => autosave.flush()}>Réessayer</Button>
        </div>
      )}
      {patients.isError && panel !== 'recipients' && <p role="alert" className="border-b bg-red-50 px-4 py-2 text-sm text-red-900">Les destinataires n&apos;ont pas pu être lus. <button type="button" className="font-medium underline" onClick={() => patients.refetch()}>Réessayer</button></p>}

      {!isLocked && (
        <Toolbar editor={editor} box={pageBox(settings)} onPicture={(file) => addPicture(editor, file)} onSearch={() => setPanel('search')}>
          <MacroMenu editor={editor} rights={rights} own={own} onSaveOwn={saveOwn} context={context} />
        </Toolbar>
      )}
      {panel === 'search' && <SearchBar editor={editor} isLocked={isLocked} onClose={() => setPanel(null)} />}

      <div ref={viewport} className="min-h-0 flex-1 overflow-auto bg-secondary">
        <LetterSheet editor={editor} settings={settings} doctor={doctor} pages={pages} zoom={zoom} isPaper={isPaper} />
      </div>

      <footer className={cn('flex min-h-12 items-center justify-between gap-2 border-t bg-card px-3 text-sm lg:px-5', (isDocument || !recipients.length) && !isPaper && 'hidden')}>
        <span className="tabular hidden min-w-0 flex-1 text-muted-foreground sm:block">{isPaper && `${pages.count} ${pages.count > 1 ? 'pages' : 'page'}, `}{words} {words > 1 ? 'mots' : 'mot'}</span>
        {!isDocument && recipients.length > 0 && (
          <div className="flex min-w-0 items-center gap-1">
            {recipients.length > 1 && <Button type="button" variant="ghost" size="icon" aria-label="Lettre précédente" onClick={() => step(-1)}><ChevronLeft /></Button>}
            <span role="status" className="min-w-0 truncate"><span className="tabular text-muted-foreground">{recipients.length > 1 && `${Math.min(at, recipients.length - 1) + 1} sur ${recipients.length} : `}</span>{patientFullName(patient)}</span>
            {recipients.length > 1 && <Button type="button" variant="ghost" size="icon" aria-label="Lettre suivante" onClick={() => step(1)}><ChevronRight /></Button>}
          </div>
        )}
        <div className="flex flex-1 items-center justify-end">
          {isPaper && (
            <>
              <Button type="button" variant="ghost" size="icon" aria-label="Réduire" disabled={zoom <= ZOOMS[0]} onClick={() => zoomBy(-1)}><ZoomOut /></Button>
              <button type="button" title="Voir toute la largeur" onClick={() => setZoomChoice(null)} className="tabular h-10 w-14 rounded-xl hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{Math.round(zoom * 100)} %</button>
              <Button type="button" variant="ghost" size="icon" aria-label="Agrandir" disabled={zoom >= ZOOMS[ZOOMS.length - 1]} onClick={() => zoomBy(1)}><ZoomIn /></Button>
            </>
          )}
        </div>
      </footer>

      {panel === 'recipients' && (
        <RecipientsDialog
          everyone={patients.everyone} isLoading={patients.isLoading} isError={patients.isError} onRetry={() => patients.refetch()}
          chosen={ids} onChange={changeIds} canAnalyse={rights.medical} user={user} onClose={() => setPanel(null)}
        />
      )}
      {panel === 'page' && <PageSettingsDialog settings={settings} doctors={doctors} doctor={doctor} onChange={changeSettings} onClose={() => setPanel(null)} />}
      {panel === 'send' && patient && (
        <EHealthBoxSender
          title={title.trim() || UNTITLED} documentId={isDocument ? autosave.getId() : undefined} isReferral patient={patient} makePdf={makePdf}
          warning={leftEmpty() && `Il reste des vides dans la lettre : ${leftEmpty()}.`}
          onSent={async (_, isSimulation) => {
            if (isSimulation || !isDocument || isLocked) return;
            autosave.change({ status: 'SENT', sent_via: 'EHEALTHBOX', sent_at: new Date().toISOString() });
            if (!(await autosave.flush())) throw new Error("La lettre n'a pas été notée comme envoyée.");
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'print' && (
        <PrintDialog
          letter={{ title: title.trim() || UNTITLED, html: editor.getHTML(), settings }} macros={macros} recipients={recipients} doctor={doctor} user={user} own={own} rights={rights}
          canKeep={rights.records && !isLocked} isRecord={isDocument && !isLocked}
          onSent={async (html) => {
            autosave.change({ content_html: html, status: 'SENT', sent_via: 'PRINT', sent_at: new Date().toISOString() });
            if (!(await autosave.flush())) throw new Error("La lettre n'a pas été notée comme envoyée.");
          }}
          onChooseRecipients={() => setPanel('recipients')}
          onClose={(result) => {
            setPanel(null);
            if (result === 'kept') toast.success(recipients.length > 1 ? 'Une copie est dans chaque dossier' : 'La copie est dans le dossier');
            if (result === 'sent') { toast.success('La lettre est notée comme envoyée'); onBack(); }
          }}
        />
      )}
    </div>
  );
}

function countWords(editor) {
  const text = editor.getText({ blockSeparator: ' ' }).trim();
  return text ? text.split(/\s+/).length : 0;
}
