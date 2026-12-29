import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { differenceInDays } from 'date-fns';
import { AlertTriangle, ExternalLink, FileText, Loader2, Paperclip, Printer, X } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import IntegrationStatusBanner from '@/components/integrations/IntegrationStatusBanner';
import { formatDate, normalizeText, toDate } from '@/components/prescriptions/drugSafety';
import { getPatientFullName, getPatientNISS } from '@/components/prescriptions/prescriptionService';
import { ask } from '@/components/ask';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { LANG } from '@/i18n/language';
import { recordPatientAccess } from '@/lib/auditLog';
import { acceptOf, fileRefusal, LETTERS } from '@/lib/fileCheck';
import { withPictures } from '@/lib/paperPictures';
import { plainError } from '@/lib/plainError';
import { uploadPrivateFile } from '@/lib/privateFiles';
import { cn } from '@/lib/utils';
import SAMv2Search from '../medications/SAMv2Search';
import { useSam } from '../medications/useSam';
import { LookIcon } from '../patients/record/look';
import { chapterIVPdf, openPrintTab } from './chapterIVPdf';
import { agreementTerm, attested, doctorLists, hasRenewal, limitsNotMet, missingChecks, termMonths, termText, versesFor } from './conditions';
import ParagraphText from './ParagraphText';
import { useParagraph } from './useParagraph';

const TYPES = [['N', 'Première demande'], ['P', 'Prolongation']];
const FUNDS = [
  ['100', 'Mutualités chrétiennes (MC)'], ['200', 'Mutualités neutres'], ['300', 'Solidaris'], ['400', 'Mutualités libérales'],
  ['500', 'Mutualités libres (Partenamut, Helan)'], ['600', 'CAAMI'], ['900', 'HR Rail'],
];
const SEXES = { male: 'M', female: 'F' };
const LIMIT_TEXTS = {
  minAge: (text) => `Cette condition vise les patients d'au moins ${text}.`,
  maxAge: (text) => `Cette condition vise les patients de ${text} au plus.`,
  sex: (text) => (text === 'F' ? 'Cette condition vise les femmes.' : 'Cette condition vise les hommes.'),
};

const Notice = ({ children }) => (
  <p className="flex items-start gap-2.5 rounded-lg bg-orange-50 px-3 py-2.5 text-sm text-orange-900">
    <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /><span className="min-w-0">{children}</span>
  </p>
);

/** Une rangée de choix, un seul à la fois. */
const Choice = ({ label, options, value, onChange }) => (
  <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
    {options.map(([key, text]) => (
      <button
        key={key} type="button" role="radio" aria-checked={value === key} onClick={() => onChange(key)}
        className={cn('min-h-11 rounded-lg border px-3.5 py-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', value === key ? 'border-primary bg-accent font-semibold' : 'bg-card hover:bg-secondary')}
      >{text}</button>
    ))}
  </div>
);

function PatientPicker({ patients, onPick }) {
  const [search, setSearch] = useState('');
  const wanted = normalizeText(search);
  const found = wanted.length < 2 ? [] : patients.filter((p) => normalizeText(`${getPatientFullName(p)} ${getPatientNISS(p)}`).includes(wanted)).slice(0, 8);
  return (
    <div className="space-y-2">
      <Label htmlFor="ch4-patient">Patient</Label>
      <Input id="ch4-patient" type="search" placeholder="Nom ou NISS" value={search} onChange={(e) => setSearch(e.target.value)} />
      <ul className="space-y-1">
        {found.map((p) => (
          <li key={p.id}><Button variant="secondary" className="w-full justify-between" onClick={() => onPick(p)}><span translate="no">{getPatientFullName(p)}</span><span className="tabular text-muted-foreground">{formatDate(p.birthDate)}</span></Button></li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Demande de remboursement Chapitre IV, sur le texte officiel du paragraphe.
 *
 * @param {object} [patient]  sinon à choisir parmi `patients`
 * @param {object} [medication]  sinon à chercher dans la liste officielle
 * @param {object} [renewalOf]  accord à prolonger
 * @param {(request: object) => void} [onSuccess]
 */
export default function ChapterIVRequestForm({ isOpen, onClose, patient: given, patients = [], medication: asked, renewalOf, onSuccess }) {
  const queryClient = useQueryClient();
  const { base } = useSam();
  const { data: doctor } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  const [picked, setPicked] = useState(null);
  const [found, setFound] = useState(null);
  const [chosenCode, setChosenCode] = useState(renewalOf?.paragraph || '');
  const [chosenType, setChosenType] = useState(renewalOf ? 'P' : 'N');
  const [checked, setChecked] = useState(() => new Set());
  const [notes, setNotes] = useState('');
  const [files, setFiles] = useState([]);
  const [fund, setFund] = useState(renewalOf?.oa_code || '');

  const patient = given || picked;
  const niss = patient ? getPatientNISS(patient) : '';
  const known = asked?.product_name || asked?.nom_produit ? asked : found;
  const name = known?.product_name || known?.nom_produit || '';
  const cnk = String(known?.cnk || '');
  const pack = useMemo(() => base?.byCnk(cnk), [base, cnk]);
  const official = useMemo(() => pack?.chapter_iv?.paragraphs || [], [pack]);
  const isUnpaid = !!pack && !pack.reimbursement;
  const code = official.some((one) => one.code === chosenCode) || !official.length ? chosenCode : official.length === 1 ? official[0].code : '';
  const { paragraph, isLoading, isError, retry } = useParagraph(code);

  const canRenew = !!paragraph && hasRenewal(paragraph);
  const type = canRenew ? chosenType : 'N';
  const verses = useMemo(() => (paragraph ? versesFor(paragraph, type) : []), [paragraph, type]);
  const missing = useMemo(() => missingChecks(verses, checked), [verses, checked]);
  const hasBoxes = verses.some((verse) => verse.isBox);
  const term = agreementTerm(verses, checked);
  const birth = toDate(patient?.birthDate);
  const limits = limitsNotMet(verses, checked, { years: birth ? differenceInDays(new Date(), birth) / 365.25 : null, sex: SEXES[patient?.gender] || null });
  const lists = doctorLists(verses);
  const isNotListed = !!paragraph && !!doctor?.numero_inami && lists.length > 0 && !lists.some((list) => paragraph.allows(list, doctor.numero_inami));
  const forms = paragraph ? paragraph.forms.filter((form) => verses.some((verse) => verse.id === form.verse)) : [];

  const choose = (set) => (value) => { set(value); setChecked(new Set()); };
  const toggle = (id) => setChecked((prev) => { const next = new Set(prev); if (!next.delete(id)) next.add(id); return next; });

  const addFiles = async (event) => {
    const chosen = Array.from(event.target.files);
    event.target.value = ''; // permet de reprendre un fichier retiré
    const refusals = await Promise.all(chosen.map((file) => fileRefusal(file, { types: LETTERS })));
    refusals.forEach((refusal, i) => refusal && toast.error(chosen[i].name, { description: refusal }));
    setFiles((prev) => [...prev, ...chosen.filter((_, i) => !refusals[i])]);
  };

  const save = useMutation({
    mutationFn: async () => {
      const attachments = [];
      for (const file of files) {
        // `url` porte l'identifiant privé du fichier : le schéma n'a pas d'autre champ
        attachments.push({ name: file.name, url: await uploadPrivateFile(file), type: file.type });
      }
      const texts = attested(verses, checked).map(({ heading, texts: lines }) => [heading, ...lines.map((line) => `✓ ${line.replace(/^\s*[-•]\s*/, '')}`)].filter(Boolean).join('\n'));
      return base44.entities.ChapterIVRequest.create({
        patient_id: patient.id,
        patient_niss: niss,
        request_type: 'medication',
        medication_cnk: cnk,
        medication_name: name,
        paragraph: code,
        diagnosis_code: '',
        diagnosis_description: paragraph?.title || '',
        justification: [canRenew && TYPES.find(([key]) => key === type)[1], ...texts, notes.trim()].filter(Boolean).join('\n\n'),
        prescriber_email: doctor.email,
        prescriber_nihii: doctor.numero_inami || '',
        ...(term && { duration_requested: termMonths(term) }),
        status: 'DRAFT',
        oa_code: fund,
        oa_name: FUNDS.find(([key]) => key === fund)?.[1] || '',
        attachments,
        ...(renewalOf && { renewal_of: renewalOf.id }),
      });
    },
    onSuccess: (request) => {
      queryClient.invalidateQueries({ predicate: ({ queryKey }) => /chapter|chapitre/i.test(String(queryKey?.[0])) });
      onSuccess?.(request);
    },
  });

  const finish = async (isPrinting) => {
    const tab = isPrinting ? openPrintTab() : null;
    try {
      const request = await save.mutateAsync();
      if (tab) {
        const doc = await chapterIVPdf({ request, patientName: getPatientFullName(patient), birthDate: patient.birthDate, doctor: await withPictures(doctor) });
        if (!tab.show(doc, `chapitre4_${code}.pdf`)) toast.info('Fenêtre bloquée par le navigateur : le PDF a été téléchargé.');
        recordPatientAccess({ patientId: patient.id, action: 'PRINT', resourceType: 'ChapterIVRequest', resourceId: request.id });
      }
      toast.success('Demande enregistrée', { description: "Elle n'est pas envoyée : remettez-la au médecin-conseil par la voie habituelle." });
      onClose();
    } catch (error) {
      tab?.close();
      toast.error("La demande n'est pas terminée", { description: plainError(error) });
    }
  };

  const close = async () => {
    if (save.isPending) return;
    const isDirty = checked.size > 0 || !!notes.trim() || files.length > 0;
    if (isDirty && !await ask({ title: 'Fermer sans enregistrer la demande ?', confirm: 'Fermer', danger: true })) return;
    onClose();
  };
  const canSave = !!patient && !!niss && !!name && !!code && !!doctor && !isLoading && !save.isPending;

  return (
    <Sheet open={isOpen} onOpenChange={(open) => { if (!open) close(); }}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-2xl lg:max-w-3xl">
        <header className="flex shrink-0 items-center gap-3 border-b px-4 py-3.5 pr-16 sm:px-6">
          <LookIcon look="chapitre" />
          <div className="min-w-0">
            <SheetTitle>{renewalOf ? 'Prolonger un accord Chapitre IV' : 'Demande Chapitre IV'}</SheetTitle>
            <SheetDescription className="break-words" translate="no">{[patient && getPatientFullName(patient), name].filter(Boolean).join(', ')}</SheetDescription>
          </div>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
          <IntegrationStatusBanner service="chapterIV" />
          {!patient && <PatientPicker patients={patients} onPick={setPicked} />}
          {patient && !niss && <Notice>Le NISS est obligatoire : complétez la fiche du patient.</Notice>}
          {!name && <div className="space-y-2"><p className="text-sm font-medium">Médicament</p><SAMv2Search onSelect={setFound} /></div>}

          {name && base && official.length === 0 && (
            <div className="space-y-2">
              <Notice>
                {isUnpaid ? "D'après la liste officielle, cette boîte n'est pas remboursée en pharmacie. Une autre marque l'est peut-être."
                  : 'La liste officielle ne donne pas de paragraphe du Chapitre IV pour ce médicament. Si vous le connaissez, écrivez son numéro.'}
              </Notice>
              <Label htmlFor="ch4-code">Numéro du paragraphe</Label>
              <Input id="ch4-code" inputMode="numeric" className="max-w-48" value={chosenCode} onChange={(e) => choose(setChosenCode)(e.target.value.replace(/\D/g, '').slice(0, 9))} />
            </div>
          )}
          {official.length > 1 && (
            <div className="space-y-2">
              <p className="text-sm font-medium">Pour quelle situation ?</p>
              <Choice label="Pour quelle situation ?" options={official.map((one) => [one.code, <span key={one.code} translate="no">{one.title || one.code}<span className="tabular mt-0.5 block text-xs font-normal text-muted-foreground">§ {one.code}</span></span>])} value={code} onChange={choose(setChosenCode)} />
            </div>
          )}

          {isLoading && <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Lecture du texte officiel…</p>}
          {isError && <div className="space-y-2"><Notice>Le texte officiel n&apos;a pas pu être lu.</Notice><Button variant="outline" size="sm" onClick={() => retry()}>Réessayer</Button></div>}
          {code && !isLoading && !isError && !paragraph && code.length > 5 && <Notice>Ce paragraphe n&apos;est pas dans la liste officielle. Vérifiez son numéro.</Notice>}

          {paragraph && (
            <>
              <div>
                <h3 translate="no" className="break-words font-semibold leading-snug first-letter:uppercase">{paragraph.title}</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  <span className="tabular">§ {paragraph.code}</span>, <span>texte officiel du {formatDate(paragraph.date)}</span>{LANG === 'en' && <>. <span>Il existe seulement en français et en néerlandais.</span></>}
                </p>
              </div>
              {canRenew && <Choice label="Type de demande" options={TYPES} value={type} onChange={choose(setChosenType)} />}
              {isNotListed && <Notice>Votre numéro INAMI ne figure pas parmi les médecins prévus pour cette demande.</Notice>}
              {!hasBoxes && <p className="text-sm text-muted-foreground">Ce texte n&apos;a pas de case à cocher. Lisez-le, puis précisez la situation du patient dans vos remarques.</p>}

              <ParagraphText verses={verses} checked={checked} incomplete={new Set(missing.map(({ verse }) => verse.id))} onToggle={toggle} />

              {limits.map(({ kind, text }) => <Notice key={kind + text}>{LIMIT_TEXTS[kind](text)}</Notice>)}
              {forms.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Formulaires de l&apos;INAMI à signer</p>
                  <div className="flex flex-wrap gap-2">
                    {forms.map((form) => (
                      <Button key={form.id} variant="outline" size="sm" asChild>
                        <a href={form.url} target="_blank" rel="noopener noreferrer"><FileText /><span translate="no">{[form.annex, form.name].filter(Boolean).join(', ') || form.id}</span><ExternalLink /></a>
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {name && patient && (
            <div className="space-y-4 border-t pt-5">
              <div className="space-y-2">
                <Label htmlFor="ch4-notes">Vos remarques</Label>
                <Textarea id="ch4-notes" rows={3} maxLength={5000} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ch4-fund">Mutuelle</Label>
                <Select value={fund} onValueChange={setFund}>
                  <SelectTrigger id="ch4-fund" className="max-w-sm"><SelectValue placeholder="Choisir" /></SelectTrigger>
                  <SelectContent>{FUNDS.map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Button variant="secondary" size="sm" asChild>
                  <label className="cursor-pointer focus-within:ring-2 focus-within:ring-ring"><Paperclip /> Joindre un document<input type="file" multiple accept={acceptOf(LETTERS)} className="sr-only" onChange={addFiles} /></label>
                </Button>
                <ul className="space-y-1">
                  {files.map((file, index) => (
                    <li key={`${file.name}-${index}`} className="flex items-center gap-2 rounded-lg bg-secondary pl-3 text-sm">
                      <span translate="no" className="min-w-0 flex-1 break-words">{file.name}</span>
                      <Button variant="ghost" size="icon" aria-label={`Retirer ${file.name}`} onClick={() => setFiles((prev) => prev.filter((_, i) => i !== index))}><X /></Button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-2 border-t px-4 py-3 sm:px-6">
          {paragraph && (
            <p className={cn('min-w-0 flex-1 basis-52 text-sm', missing.length > 0 && 'text-orange-900')}>
              {missing.length > 0
                ? <><span>{missing.reduce((sum, one) => sum + one.needed - one.count, 0) > 1 ? 'Il manque des cases à cocher dans les phrases en orange.' : 'Il manque une case à cocher dans la phrase en orange.'}</span></>
                : term && <span>{`Accord prévu : ${termText(term)} au plus.`}</span>}
            </p>
          )}
          <Button variant="outline" disabled={!canSave} onClick={() => finish(false)}>Enregistrer</Button>
          <Button disabled={!canSave} onClick={() => finish(true)}>{save.isPending ? <Loader2 className="animate-spin" /> : <Printer />} Enregistrer et imprimer</Button>
        </footer>
      </SheetContent>
    </Sheet>
  );
}
