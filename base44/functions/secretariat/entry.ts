import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { clientIp, forbidden, isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { addDays, brusselsDate } from '../../shared/brussels.ts';
import { asId, asText, readBody } from '../../shared/input.ts';
import { nameOf, withChosenName } from '../../shared/names.ts';
import { balanceOf, doctorIdOf, doctorsFor, ELECTRONIC, isBiller, isRefused, isSecretary, patientDueOf, setMandate, statusOncePaid } from '../../shared/officeBilling.ts';
import { internshipFields, traineeOnDay, traineesOf } from '../../shared/internship.ts';
import { matchesNiss, writtenNiss } from '../../shared/niss.ts';
import { type Billed, checkAmounts, FLAGS, isKnownCode, isPreferentialRight, knownSituation, officialRate, type PriceLine, type Situation, type Verdict } from '../../shared/officialRates.ts';
import { READ_ON } from '../../shared/officialRatesData.ts';
import { ADMIN_VIEW, adminChanges, hasWrongPostalCode, readAdminFields } from '../../shared/patientAdmin.ts';
import { isMember, keeperOf, NOT_MERGED, practiceStamp } from '../../shared/practice.ts';
import { isNurse } from '../../shared/staff.ts';

/**
 * Le secrétariat facture au nom d'un médecin qui l'y autorise, prépare ses ordonnances sans en faire, et tient la
 * partie administrative des dossiers du cabinet.
 *
 * Il ne lit ni n'écrit aucune facture directement : les règles de Invoice le lui refusent. Tout passe par
 * ici, où l'autorisation, le cabinet et les montants sont revérifiés à chaque demande.
 *
 * Médecin :
 *  - mandates       : le secrétariat de son cabinet, et qui facture pour lui
 *  - set_mandate    : autorise une personne, ou l'arrête
 *  - answer_renewal : répond à une demande d'ordonnance transmise, et prévient qui l'a transmise
 * Médecin et secrétariat :
 *  - send           : classe des attestations comme transmises (MyCareNet n'est pas encore relié), sauf celles dont
 *                     le prix ne tient pas
 * Secrétaire médicale :
 *  - doctors        : médecins pour qui il facture, avec ce qui figure sur un reçu, et le nom de ceux qui ne l'ont pas autorisé
 *  - ask_mandate    : demande à un de ces médecins son autorisation ; lui seul la donne
 *  - patient_status : BIM, DMG et assurance d'un patient, qui décident du prix
 *  - note_status    : note BIM ou DMG dans la fiche
 *  - invoices       : factures de ces médecins : 90 jours, et celles d'un an qui attendent encore quelque chose ;
 *                     toutes pour un patient précis
 *  - refused_count  : nombre d'attestations refusées par une mutuelle
 *  - to_bill        : visites terminées des 14 derniers jours sans attestation, chez ces médecins : qui, quand, rien de médical
 *  - no_bill        : rien à facturer pour cette visite ; elle quitte la liste
 *  - bill           : crée une attestation, et note le paiement s'il est fait. Pour une visite de la liste, à la date de la visite
 *  - pay            : note le paiement d'une attestation existante
 *  - cancel         : annule le jour même une attestation qu'il a encodée
 * Secrétariat et infirmière, sans autorisation d'un médecin : c'est le travail d'accueil de tout le cabinet
 *  - ask_renewal    : transmet une demande d'ordonnance ; seul le médecin prescrit
 *  - create_patient : crée un dossier partagé, ou rend celui qui porte déjà ce numéro national
 *  - update_patient : corrige l'identité, les coordonnées ou la mutuelle
 * Secrétariat :
 *  - consultations, save_consultation, cancel_consultation : prépare une consultation au nom d'un médecin du cabinet,
 *                     en brouillon. Elle n'entre au dossier que lorsque ce médecin la termine ; dès qu'il l'ouvre, le
 *                     secrétariat ne la lit et ne la change plus. Une secrétaire note le motif et ce que dit le patient,
 *                     une secrétaire médicale tout le texte
 *  - prepared       : rendez-vous dont la consultation est déjà préparée, pour le montrer dans l'agenda
 */

const bad = (error: string, status = 400) => Response.json({ error }, { status });
const NOT_ALLOWED = 'Aucun médecin ne vous autorise à facturer en son nom';
/** Ce qu'il faut du médecin pour calculer et imprimer, et rien d'autre de son compte. */
const DOCTOR_FIELDS = [
  'id', 'full_name', 'email', 'specialite', 'numero_inami', 'is_conventionne', 'iban', 'adresse_cabinet', 'telephone_cabinet', 'logo_papiers',
  'prestations_habituelles', 'mode_paiement_habituel',
];
const INVOICE_FIELDS = [
  'id', 'invoice_number', 'patient_id', 'patient_name', 'type', 'payment_method', 'status', 'oa_code', 'oa_name', 'oa_response', 'oa_error_code',
  'stagiaire_id', 'stagiaire_nom', 'invoice_lines', 'total_amount', 'amount_paid', 'amount_due', 'patient_contribution', 'insurance_contribution', 'invoice_date', 'due_date',
  'sent_at', 'envoye_par', 'payment_terms', 'encode_par', 'encode_par_id',
];
const INSURED_FIELDS = ['insurance_period_end', 'last_checked_at'];
const DMG_FIELDS = ['statut', 'date_expiration', 'medecin_dmg_nihii'];
const NOTED_FIELDS = ['bim', 'bim_note_le', 'dmg_au_cabinet', 'dmg_generaliste'];
/** Mode de paiement d'une attestation, et celui de l'encaissement. */
const PAYMENTS = new Map([['CARD', 'CARD'], ['CASH', 'CASH'], ['BANK', 'BANK_TRANSFER'], ['PAYCONIQ', 'BANK_TRANSFER']]);
const RECEIVED = [...new Set(PAYMENTS.values())];
/** Ce que le secrétariat écrit dans une consultation, et la longueur admise. */
const NOTE_FIELDS: Record<string, number> = { motif: 300, anamnese: 10_000, examen_clinique: 10_000, diagnostic: 2_000, prescriptions: 10_000 };
/** Ce qu'une secrétaire sans fonction médicale en écrit : ce que le patient dit au téléphone ou au guichet. */
const DESK_FIELDS = ['motif', 'anamnese'];
/** Une visite encodée après coup : pas plus d'un an en arrière. À venir : seulement pour un rendez-vous de l'agenda, dans l'année. */
const VISIT_DAYS = 365;
const FREED = ['Annulé', 'Report', 'Reporté'];
/** Jours pendant lesquels une visite terminée attend dans « À facturer ». */
const TO_BILL_DAYS = 14;
const MAX_LINES = 30;
const MAX_CENTS = 10_000_00;
const MAX_INVOICES = 1000;
const RECENT_DAYS = 90;
/** Au-delà, une attestation ou un dossier déjà enregistré ne se corrige plus en le renvoyant. */
const RETRY_MS = 10 * 60_000;
const MAX_SENT = 200;
/** Pas encore transmise. « Non transmise » : donnée sur papier, ou jamais mise à l'envoi ; elle ne part que si on la choisit. */
const SENDABLE = ['PENDING', 'NOT_SENT', 'ERROR_CORRECTED'];
/** Une demande d'autorisation ne se répète pas avant une semaine. */
const ASK_AGAIN_MS = 7 * 86_400_000;

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
const pick = (row: Row, fields: string[]): Row => Object.fromEntries(fields.filter((field) => row[field] !== undefined).map((field) => [field, row[field]]));
const cents = (value: unknown): number | null => (Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_CENTS ? value as number : null);
const patientNameOf = (patient: Row): string => {
  const name = patient.name?.find?.((n: Row) => n.use === 'official') || patient.name?.[0];
  return `${(name?.given || []).join(' ')} ${name?.family || ''}`.trim();
};

/**
 * Deux demandes identiques parties en même temps créent deux fiches : la première reste, l'autre s'efface.
 * Rend la fiche gardée.
 */
// deno-lint-ignore no-explicit-any
async function keepFirst(entity: any, record: Row, query: Row): Promise<Row> {
  const twins: Row[] = await entity.filter(query, 'created_date', 20);
  const [first = record] = twins.sort((a, b) => `${a.created_date} ${a.id}`.localeCompare(`${b.created_date} ${b.id}`));
  if (first.id !== record.id) await entity.delete(record.id);
  return first;
}

/** Un code INAMI a six chiffres ; le reste est un frais fixe ou une ligne libre, sans tarif officiel. */
const isOfficial = (code: unknown): boolean => /^\d{6}$/.test(String(code ?? ''));

/** Les prix et la part de la mutuelle tiennent-ils ? Un tarif plus récent, entré dans la base, l'emporte sur la liste officielle : il n'est alors pas vérifié. */
async function verdictOn(db: Row, lines: PriceLine[], billed: Billed): Promise<Verdict> {
  const official = lines.filter(({ code }) => isOfficial(code));
  const verdict = checkAmounts(official, billed);
  if (!verdict.refusal) return verdict;
  const rows: Row[] = await db.NomenCode.filter({ code: { $in: [...new Set(official.map(({ code }) => code))] } }, 'code', 200);
  const newer = rows.filter(({ code, valid_from: from }) => {
    const day = from?.slice(0, 10) || '';
    return day > READ_ON && day <= billed.day && day > (officialRate(code, billed.situation, billed)?.from || '');
  });
  return newer.length ? checkAmounts(official, billed, newer.map(({ code }) => code)) : verdict;
}

/** Deux saisies sont les mêmes si elles facturent les mêmes prestations, au même prix. */
const linesKey = (lines: Row[]): string => lines.map((line) => [line.nomenclature_code, line.description, line.quantity, line.unit_price].join('|')).join('\n');

/** Lignes vérifiées, ou null. Les totaux sont toujours recalculés ici. */
function readLines(value: unknown): Row[] | null {
  if (!Array.isArray(value) || !value.length || value.length > MAX_LINES) return null;
  const lines = value.map((line: Row) => {
    const code = asText(line?.code, 30);
    const label = asText(line?.label, 300);
    const price = cents(line?.price);
    const quantity = line?.quantity ?? 1;
    if (!code || !label || price === null || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) return null;
    return { nomenclature_code: code, nomenclature_label: label, quantity, unit_price: price, amount: price * quantity };
  });
  return lines.every(Boolean) ? lines as Row[] : null;
}

/**
 * Classe des attestations comme transmises : un envoi par médecin et par mutuelle, car chacun part avec le certificat
 * de son médecin. Celle dont le prix ne tient pas reste dans la file, avec la raison.
 *
 * @param entities  accès avec lequel écrire : celui du médecin, soumis aux règles, ou celui du serveur
 * @param doctorOf  médecin d'une facture ; son nom et son numéro INAMI, relus à cet instant, partent avec elle
 * @param sender    nom de la personne qui envoie, gardé sur chaque attestation
 * @param stamp     champs communs aux envois
 */
async function sendInvoices({ db, entities, waiting, doctorOf, sender, stamp, batchNumber, journal }: {
  db: Row; entities: Row; waiting: Row[]; doctorOf: (invoice: Row) => Row | undefined; sender: string; stamp: Row; batchNumber: string; journal: (id: string, details: Row) => Promise<unknown>;
}) {
  const patientIds = [...new Set(waiting.map((invoice) => invoice.patient_id))];
  const [patients, checks]: Row[][] = await Promise.all([
    // Avec le même accès que l'écriture : une attestation peut porter l'identifiant du patient d'un autre cabinet.
    entities.Patient.filter({ id: { $in: patientIds } }, 'created_date', MAX_SENT), entities.Assurabilite.filter({ patient_id: { $in: patientIds } }, '-last_checked_at', 1000),
  ]);
  const traineeOf = await traineeOnDay(db, [...new Set(waiting.map(doctorIdOf))].filter(Boolean));
  const refused: Row[] = [];
  const unverified = new Set<string>();
  const groups = new Map<string, Row[]>();
  for (const invoice of waiting) {
    const patient = patients.find(({ id }) => id === invoice.patient_id) || {};
    const lines: Row[] = invoice.invoice_lines || [];
    const doctor = doctorOf(invoice);
    if (!doctor?.numero_inami) { refused.push({ id: invoice.id, reason: 'Le numéro INAMI du médecin manque. Il doit l\'enregistrer dans son profil.' }); continue; }
    // Un eAttest payé : le patient attend son remboursement, l'attestation part telle quelle. Une ancienne facture sans lignes n'a rien à comparer.
    if (lines.length && !(invoice.type === 'EATTEST' && invoice.amount_paid > 0)) {
      const day = invoice.invoice_date.slice(0, 10);
      const { situation, checkedOn } = knownSituation({ patient, insured: checks.find((check) => check.patient_id === patient.id), dmgs: [], day });
      const verdict = await verdictOn(db, lines.map((line) => ({ code: line.nomenclature_code, price: line.unit_price || 0, quantity: line.quantity || 1 })), {
        day, birthDate: patient.birthDate, isConventioned: doctor.is_conventionne !== false, insurance: invoice.insurance_contribution || 0,
        // Un statut noté après la visite ne dit pas ce qu'il était ce jour-là.
        situation: checkedOn && checkedOn <= day ? { preferential: situation.preferential } : {},
      });
      if (verdict.refusal) { refused.push({ id: invoice.id, reason: verdict.refusal }); continue; }
      verdict.unverified.forEach((code) => unverified.add(code));
    }
    const insurer = invoice.oa_name?.trim() || patient.mutuelle?.trim() || '';
    const key = `${doctorIdOf(invoice)}|${insurer}`;
    groups.set(key, [...(groups.get(key) || []), { ...invoice, oa_name: insurer }]);
  }

  const sentAt = new Date().toISOString();
  let sent = 0;
  let batches = 0;
  for (const group of groups.values()) {
    const [first] = group;
    const doctor = doctorOf(first)!;
    const signature = { medecin_nom: nameOf(doctor), medecin_inami: doctor.numero_inami };
    const describe = (list: Row[]) => {
      const sum = (field: string) => list.reduce((total, invoice) => total + (invoice[field] || 0), 0);
      return {
        invoice_ids: list.map(({ id }) => id), invoice_count: list.length,
        total_amount: sum('total_amount'), insurance_total: sum('insurance_contribution'), patient_total: sum('patient_contribution'),
      };
    };
    // Trois chiffres : d'anciennes factures portent à cette place le numéro d'affiliation du patient.
    const insurerCode = group.map(({ oa_code: code }) => code).find((code) => /^\d{3}$/.test(code || ''));
    const number = batchNumber || `LOT-${sentAt.replace(/\D/g, '').slice(0, 14)}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
    const batch = await entities.InvoiceBatch.create({
      medecin_id: doctorIdOf(first), ...stamp, ...signature, status: 'SENDING', trigger: 'manual', sent_at: sentAt, batch_number: batchNumber && batches ? `${number}-${batches + 1}` : number,
      oa_code: insurerCode || first.oa_name || 'INCONNU', oa_name: first.oa_name || 'Mutuelle inconnue', ...describe(group),
    });
    // Chaque attestation n'est prise que si elle attend encore : un autre poste l'envoie ou l'annule peut-être.
    const taken: Row[] = [];
    for (const invoice of group) {
      // Écrit par le serveur seul, avant l'envoi : ce que la mutuelle reçoit ne vient jamais de l'écran.
      // L'auteur d'abord : lui seul ne peut pas se cacher derrière un autre identifiant.
      const visitDay = invoice.invoice_date.slice(0, 10);
      const trainee = traineeOf(doctor.id, invoice.created_by_id, visitDay) || traineeOf(doctor.id, invoice.stagiaire_id, visitDay);
      await db.Invoice.update(invoice.id, { ...signature, ...internshipFields(doctor, trainee) });
      const { updated } = await entities.Invoice.updateMany({ id: invoice.id, status: invoice.status }, { $set: { status: 'SENT', batch_id: batch.id, sent_at: sentAt, envoye_par: sender } });
      if (updated) taken.push(invoice);
    }
    if (!taken.length) { await entities.InvoiceBatch.delete(batch.id); continue; }
    await entities.InvoiceBatch.update(batch.id, { status: 'SENT', ...describe(taken) });
    await journal(batch.id, { medecin: doctorOf(first)?.email, nombre: taken.length });
    sent += taken.length;
    batches += 1;
  }
  return { sent, batches, refused, unverified: [...unverified] };
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await sessionUser(base44);
    if (!user) return bad('Non autorisé', 401);
    const db = base44.asServiceRole.entities;
    const body = await readBody(req);
    // Un médecin seul envoie aussi ses attestations ; tout le reste se passe entre collègues.
    const isOwnSending = body.action === 'send' && isDoctor(user);
    if (!isMember(user) && !isOwnSending) return forbidden('Il faut travailler dans un cabinet');
    const practice = practiceStamp(user).cabinet_id;
    const journal = (action: string, entity: string, id: string, details: unknown) => db.AuditLog.create({
      cabinet_id: practice, user_email: user.email, action, target_entity: entity, target_id: id,
      details: JSON.stringify(details), timestamp: new Date().toISOString(),
    });

    /** Attestations électroniques choisies, encore à envoyer, que cet accès permet de lire. */
    const readWaiting = async (entities: Row, query: Row = {}): Promise<Row[] | null> => {
      const ids = [...new Set((Array.isArray(body.invoice_ids) ? body.invoice_ids : []).map(asId))].filter(Boolean);
      return ids.length && ids.length <= MAX_SENT ? entities.Invoice.filter({ id: { $in: ids }, ...query, type: { $in: ELECTRONIC }, status: { $in: SENDABLE } }, '-invoice_date', MAX_SENT) : null;
    };
    if (isOwnSending) {
      // Avec l'accès du médecin : les règles de Invoice et de InvoiceBatch décident, comme quand son écran écrivait lui-même.
      const waiting = await readWaiting(base44.entities);
      if (!waiting) return bad('Choisissez les attestations à envoyer');
      const others = [...new Set(waiting.map(doctorIdOf))].filter((id) => id && id !== user.id);
      const doctors: Row[] = [user, ...(others.length ? await db.User.filter({ id: { $in: others } }, 'full_name', 200) : [])];
      const isColleague = (id: string) => id === user.id || doctors.some((doctor) => doctor.id === id && doctor.cabinet_membre === 'oui' && doctor.cabinet_id === practice);
      // Médecin parti ou d'un autre cabinet : seulement ce qu'il a écrit lui-même, ou ce que le secrétariat a encodé quand il l'y autorisait.
      const foreign = waiting.filter((invoice) => doctorIdOf(invoice) && !isColleague(doctorIdOf(invoice)) && invoice.created_by_id !== doctorIdOf(invoice)).map(({ id }) => id);
      const encoded: Row[] = foreign.length ? await db.AuditLog.filter({ action: 'SERVER_INVOICE_BY_SECRETARIAT', target_id: { $in: foreign }, cabinet_id: practice }, 'timestamp', MAX_SENT) : [];
      const isUnproven = (invoice: Row) => foreign.includes(invoice.id) && !encoded.some((line) => line.target_id === invoice.id);
      // L'assistant n'a pas le certificat de son maître de stage : une attestation au nom de celui-ci attend qu'il l'envoie, lui ou son secrétariat.
      const isTheirs = (invoice: Row) => user.role !== 'admin' && !!doctorIdOf(invoice) && doctorIdOf(invoice) !== user.id;
      const held = waiting.filter((invoice) => isTheirs(invoice) || isUnproven(invoice)).map((invoice) => ({
        id: invoice.id,
        reason: isTheirs(invoice) ? "Elle est au nom d'un autre médecin : c'est lui qui l'envoie, ou son secrétariat." : 'Ce médecin ne travaille pas dans votre cabinet. Envoyez-la sur papier, ou annulez-la.',
      }));
      const result = await sendInvoices({
        db, entities: base44.entities, waiting: waiting.filter((invoice) => !isTheirs(invoice) && !isUnproven(invoice)), doctorOf: (invoice) => doctors.find(({ id }) => id === (doctorIdOf(invoice) || user.id)),
        sender: nameOf(user), stamp: { cabinet_id: practice, ...(user.role !== 'admin' && { medecin_id: user.id }) }, batchNumber: asText(body.batch_number, 60),
        journal: (id, details) => journal('SERVER_INVOICES_SENT', 'InvoiceBatch', id, details),
      });
      return Response.json({ ...result, refused: [...result.refused, ...held] });
    }

    if (body.action === 'mandates' || body.action === 'set_mandate') {
      if (!isDoctor(user)) return forbidden();
      const office: Row[] = (await db.User.filter({ cabinet_id: practice, cabinet_membre: 'oui' }, 'full_name', 200)).filter(isBiller);
      const active: Row[] = await db.BillingMandate.filter({ medecin_id: user.id, cabinet_id: practice, statut: 'active' }, 'debut', 200);
      // Une autorisation reste visible, et s'arrête, même si la personne a changé de rôle entre-temps.
      for (const { secretaire_id: id } of active) {
        const other = !office.some((person) => person.id === id) && await db.User.get(id).catch(() => null);
        if (other) office.push(other);
      }
      if (body.action === 'mandates') {
        return Response.json({
          people: office.map((person) => ({ id: person.id, full_name: nameOf(person), since: active.find((m) => m.secretaire_id === person.id)?.debut || null })),
        });
      }
      const person = office.find(({ id }) => id === asId(body.secretary_id));
      if (!person) return bad("Cette personne n'est pas secrétaire médicale dans votre cabinet", 404);
      const isOn = body.on === true;
      if (isOn && !isBiller(person)) return bad("Cette personne n'est pas secrétaire médicale dans votre cabinet", 404);
      if (isOn && !user.numero_inami) return bad("Enregistrez d'abord votre numéro INAMI : il figure sur chaque attestation.", 409);
      await setMandate(db, user, person, isOn);
      await journal(isOn ? 'SERVER_BILLING_MANDATE_GIVEN' : 'SERVER_BILLING_MANDATE_ENDED', 'User', person.id, { secretariat: person.email });
      await db.Notification.create({
        recipient_email: person.email, type: 'general', read: false, archived: false,
        title: isOn ? 'Vous pouvez facturer' : 'Facturation arrêtée',
        message: isOn ? `Dr ${nameOf(user)} vous autorise à facturer en son nom. Rechargez la page pour voir « Facturation » dans le menu.`
          : `Dr ${nameOf(user)} ne vous autorise plus à facturer en son nom.`,
      }).catch((error: Error) => console.error('Secrétariat non prévenu:', error?.message));
      return Response.json({ on: isOn });
    }

    if (body.action === 'answer_renewal') {
      if (!isDoctor(user)) return forbidden();
      const request = await db.PrescriptionRenewalRequest.get(asId(body.request_id)).catch(() => null);
      if (!request?.transmise_par_id || request.cabinet_id !== practice) return bad('Demande introuvable', 404);
      if (request.status !== 'PENDING') return Response.json({ status: request.status });
      const prescriptionId = asId(body.prescription_id);
      const isAccepted = body.accepted === true;
      const [prescription] = isAccepted && prescriptionId ? await base44.entities.Prescription.filter({ id: prescriptionId, patient_id: request.patient_id }) : [];
      if (isAccepted && !prescription) return bad("Enregistrez d'abord l'ordonnance");
      const status = isAccepted ? 'APPROVED' : 'DENIED';
      const note = asText(body.note, 500);
      await db.PrescriptionRenewalRequest.update(request.id, {
        status, physician_decision: { decision: status, reviewed_by: user.email, reviewed_at: new Date().toISOString(), notes: note },
        ...(prescription ? { final_prescription_id: prescription.id } : { denial_reason: note }),
      });
      await journal('SERVER_RENEWAL_ANSWERED', 'PrescriptionRenewalRequest', request.id, { reponse: status });
      const [sender, patient] = await Promise.all([request.transmise_par_id, request.patient_id].map((id, i) => db[i ? 'Patient' : 'User'].get(id).catch(() => null)));
      if (sender && patient?.cabinet_id === practice && isMember(sender) && sender.cabinet_id === practice) {
        // Ni médicament, ni motif médical : le secrétariat sait seulement quoi dire au patient.
        await db.Notification.create({
          recipient_email: sender.email, type: 'general', read: false, archived: false, title: prescription ? 'Ordonnance faite' : 'Ordonnance refusée',
          message: `${patientNameOf(patient)} : ${prescription ? `Dr ${nameOf(user)} a fait l'ordonnance.` : `Dr ${nameOf(user)} ne fait pas l'ordonnance.`}${note ? ` ${note}` : ''}`,
          link: `Patients?patient=${patient.id}`, patient_id: patient.id, patient_name: patientNameOf(patient),
        }).catch((error: Error) => console.error('Secrétariat non prévenu:', error?.message));
      }
      return Response.json({ status });
    }

    if (isDoctor(user)) return forbidden('Réservé au secrétariat');

    /** Le patient voit dans l'historique de son dossier qui a facturé, encaissé ou annulé en son nom. */
    const trace = (action: 'CREATE' | 'UPDATE', patientId: string, type: string, id: string) => db.DataAccessLog.create({
      cabinet_id: practice, user_email: user.email, patient_id: patientId, action, resource_type: type, resource_id: id, timestamp: new Date().toISOString(),
      justification: '', data_fields_accessed: [], ip_address: clientIp(req), user_agent: asText(req.headers.get('user-agent'), 300),
    });

    /** Dossier partagé du cabinet. Un patient qui refuse le partage ne se facture que par son médecin. */
    const readPatient = async (value: unknown): Promise<Row | null> => {
      const patient = await db.Patient.get(asId(value)).catch(() => null);
      return patient && patient.cabinet_id === practice && !patient.fusionne_dans ? patient : null;
    };

    if (body.action === 'ask_renewal') {
      const [patient, doctor] = await Promise.all([readPatient(body.patient_id), db.User.get(asId(body.doctor_id)).catch(() => null)]);
      if (!patient) return bad('Dossier introuvable', 404);
      if (!isDoctor(doctor) || !isMember(doctor) || doctor.cabinet_id !== practice) return bad('Choisissez un médecin de votre cabinet');
      const wanted = asText(body.text, 500);
      const ref = asId(body.ref);
      if (!wanted || !ref) return bad('Écrivez ce que le patient demande');
      const [known] = await db.PrescriptionRenewalRequest.filter({ creation_ref: ref, patient_id: patient.id }, 'created_date', 1);
      if (known) return Response.json({ id: known.id });
      const isUrgent = body.urgent === true;
      const created = await db.PrescriptionRenewalRequest.create({
        // Un nom, pas un e-mail : l'adresse ouvrirait la demande, et la décision, à qui l'a transmise.
        patient_id: patient.id, requested_at: new Date().toISOString(), requested_by: `${nameOf(user)} (${isNurse(user) ? 'soins infirmiers' : 'secrétariat'})`, transmise_par_id: user.id, medecin_email: doctor.email,
        status: 'PENDING', priority: isUrgent ? 'URGENT' : 'NORMAL', medications: [{ nom_produit: wanted }], cabinet_id: practice, creation_ref: ref,
      });
      const request = await keepFirst(db.PrescriptionRenewalRequest, created, { creation_ref: ref, transmise_par_id: user.id });
      if (request.id !== created.id) return Response.json({ id: request.id });
      await journal('SERVER_RENEWAL_ASKED', 'PrescriptionRenewalRequest', request.id, { medecin: doctor.email });
      await db.Notification.create({
        recipient_email: doctor.email, type: 'prescription_renewal', priority: isUrgent ? 'urgent' : 'normal', read: false, archived: false,
        title: "Demande d'ordonnance", message: `${patientNameOf(patient)}, transmise par ${nameOf(user)}`, link: `Patients?patient=${patient.id}&tab=ordonnances`,
        related_entity_type: 'Patient', related_entity_id: patient.id, patient_id: patient.id, patient_name: patientNameOf(patient), action_required: true,
      }).catch((error: Error) => console.error('Médecin non prévenu:', error?.message));
      return Response.json({ id: request.id });
    }

    if (body.action === 'create_patient' || body.action === 'update_patient') {
      const isNew = body.action === 'create_patient';
      const ref = asId(body.ref);
      const known = isNew ? (ref && (await db.Patient.filter({ creation_ref: ref, cabinet_id: practice }, 'created_date', 1))[0]) || null : await readPatient(body.patient_id);
      if (!isNew && !known) return bad('Dossier introuvable', 404);
      const { fields, error } = readAdminFields(body.fields, { isNew });
      if (error) return bad(error);
      if (isNew && !ref) return bad('La demande est incomplète.');

      const answer = (patient: Row, isExisting = false) => Response.json({ patient: pick(patient, ADMIN_VIEW), ...(isExisting && { existing: true }) });
      // Une vieille demande qui revient ne défait pas ce qui a été corrigé depuis.
      if (isNew && known && Date.now() - Date.parse(known.created_date) > RETRY_MS) return answer(known);
      const changes = adminChanges(known || {}, fields!);
      if (hasWrongPostalCode(fields!, changes)) return bad('Un code postal belge a quatre chiffres.');
      if (known && !Object.keys(changes).length) return answer(known);

      // Tous les cabinets sont lus, pour prévenir le bon médecin. La réponse, elle, ne parle que des dossiers partagés ici.
      const niss = changes.identifier && fields!.niss ? changes.identifier[0].value : '';
      const same: Row[] = niss ? (await db.Patient.filter({ 'identifier.value': { $in: writtenNiss(niss) } }, 'created_date', 200))
        .filter((other: Row) => other.id !== known?.id && !other.fusionne_dans && matchesNiss(other, niss)) : [];
      const shared = same.find((other) => other.cabinet_id === practice);
      if (shared) return known ? bad('Ce numéro national se trouve déjà dans un autre dossier.', 409) : answer(shared, true);

      let patient: Row;
      if (known) {
        // Un refus de partage noté entre-temps l'emporte.
        const { updated } = await db.Patient.updateMany({ id: known.id, cabinet_id: practice }, { $set: changes });
        if (!updated) return bad('Dossier introuvable', 404);
        patient = { ...known, ...changes };
        await journal('SERVER_PATIENT_CORRECTED_BY_SECRETARIAT', 'Patient', patient.id, { champs: Object.keys(changes) });
      } else {
        // Écrit par le serveur : l'auteur d'une fiche la lit pour toujours, même après avoir quitté le cabinet.
        const created = await db.Patient.create({ ...changes, statut: 'Actif', cabinet_id: practice, creation_ref: ref });
        const first = await keepFirst(db.Patient, created, { creation_ref: ref, cabinet_id: practice });
        if (first.id !== created.id) return answer(first);
        const twin = niss ? await keepFirst(db.Patient, created, { cabinet_id: practice, 'identifier.value': { $in: writtenNiss(niss) }, ...NOT_MERGED }) : created;
        if (twin.id !== created.id) return answer(twin, true);
        patient = created;
        await journal('SERVER_PATIENT_BY_SECRETARIAT', 'Patient', patient.id, { champs: Object.keys(changes) });
      }
      await trace(known ? 'UPDATE' : 'CREATE', patient.id, 'Identité et coordonnées', patient.id);

      // Un médecin d'ici suit déjà ce patient dans un dossier que le secrétariat ne voit pas : lui seul l'apprend.
      // Un dossier d'un autre cabinet n'est dit à personne : ce serait révéler où le patient se soigne.
      const keeperIds = [...new Set(same.map((other) => other.cabinet_id || keeperOf(other)))].filter(Boolean);
      const keepers: Row[] = keeperIds.length ? (await db.User.filter({ id: { $in: keeperIds }, cabinet_id: practice, cabinet_membre: 'oui' }, 'email', 50)).filter(isDoctor) : [];
      for (const keeper of keepers) {
        await db.Notification.create({
          recipient_email: keeper.email, type: 'general', read: false, archived: false, title: 'Ce patient a un second dossier',
          message: `${patientNameOf(patient)} : ${nameOf(user)} a encodé un dossier que tout le cabinet voit. Vous suivez déjà ce patient dans un dossier à vous seul. S'il refuse toujours le partage, notez-le aussi dans ce nouveau dossier, sous « Identité ».`,
          link: `Patients?patient=${patient.id}`, patient_id: patient.id, patient_name: patientNameOf(patient),
        }).catch((failure: Error) => console.error('Médecin non prévenu:', failure?.message));
      }
      return answer(patient);
    }

    if (!isSecretary(user)) return forbidden('Réservé au secrétariat');

    if (body.action === 'prepared') {
      const ids = [...new Set((Array.isArray(body.rendez_vous_ids) ? body.rendez_vous_ids : []).map(asId))].filter(Boolean).slice(0, 500);
      const found: Row[] = ids.length ? await db.Consultation.filter({ rendez_vous_id: { $in: ids }, cabinet_id: practice, encode_par: { $nin: [null, ''] } }, '-date_consultation', 500) : [];
      return Response.json({ prepared: found.map((row) => ({
        rendez_vous_id: row.rendez_vous_id, par: row.encode_par,
        // Retirer la sienne se peut tant que le médecin ne l'a pas ouverte ; la fiche n'est désignée que dans ce cas.
        ...(row.encode_par_id === user.id && row.statut === 'Brouillon' && !row.draft_data && { id: row.id, patient_id: row.patient_id }),
      })) });
    }

    if (['consultations', 'save_consultation', 'cancel_consultation'].includes(body.action)) {
      const id = asId(body.consultation_id);
      const mine: Row[] = await db.Consultation.filter({
        encode_par_id: user.id, cabinet_id: practice,
        ...(body.action === 'consultations' ? { patient_id: asId(body.patient_id) || 'aucun' } : id ? { id } : { creation_ref: asId(body.ref) || 'aucune' }),
      }, '-date_consultation', 50);
      const doctorNames = async (rows: Row[]) => {
        const emails = [...new Set(rows.map((row) => row.medecin_email))];
        const people: Row[] = emails.length ? await db.User.filter({ email: { $in: emails } }, 'full_name', 50) : [];
        return (row: Row) => nameOf(people.find(({ email }) => email === row.medecin_email) || { email: row.medecin_email });
      };
      const isUntouched = (row: Row) => row.statut === 'Brouillon' && !row.draft_data;
      if (body.action === 'consultations') {
        const patient = await readPatient(body.patient_id);
        if (!patient) return bad('Dossier introuvable', 404);
        const doctorName = await doctorNames(mine);
        return Response.json({
          consultations: mine.map((row) => ({
            id: row.id, date_consultation: row.date_consultation, medecin_nom: doctorName(row), ...(row.rendez_vous_id && { rendez_vous_id: row.rendez_vous_id }),
            state: isUntouched(row) ? 'waiting' : row.statut === 'Brouillon' ? 'opened' : 'done',
            // Son propre texte, tant que le médecin n'y a pas touché. Après, c'est le dossier médical.
            ...(isUntouched(row) && { medecin_email: row.medecin_email, ...pick(row, Object.keys(NOTE_FIELDS)) }),
          })),
        });
      }
      const [known] = mine;
      const taken = () => bad('Le médecin a déjà ouvert cette consultation : lui seul la change maintenant.', 409);
      if (body.action === 'cancel_consultation') {
        if (!known) return bad('Consultation introuvable', 404);
        if (!isUntouched(known)) return taken();
        await db.Consultation.delete(known.id);
        await journal('SERVER_CONSULTATION_CANCELLED_BY_SECRETARIAT', 'Consultation', known.id, { medecin: known.medecin_email });
        await trace('UPDATE', known.patient_id, 'Consultation préparée, puis retirée', known.id);
        return Response.json({ id: known.id });
      }

      const [patient, doctor] = await Promise.all([readPatient(body.patient_id), db.User.get(asId(body.doctor_id)).catch(() => null)]);
      if (!patient) return bad("Ce dossier n'est pas partagé dans le cabinet : seul son médecin peut y écrire", 404);
      if (!isDoctor(doctor) || !isMember(doctor) || doctor.cabinet_id !== practice) return bad('Choisissez un médecin de votre cabinet');
      const ref = asId(body.ref);
      const mayWrite = Object.entries(NOTE_FIELDS).filter(([field]) => isBiller(user) || DESK_FIELDS.includes(field));
      const texts = Object.fromEntries(mayWrite.map(([field, length]) => [field, asText(body[field], length)]));
      // Le rendez-vous de ce patient, dans cet agenda : sans lui, rien ne se prépare pour un autre jour à venir.
      const rdvId = asId(body.rendez_vous_id);
      const rdv = rdvId ? await db.RendezVous.get(rdvId).catch(() => null) : null;
      if (rdvId && (rdv?.cabinet_id !== practice || rdv.patient_id !== patient.id || FREED.includes(rdv.statut))) return bad("Ce rendez-vous n'est plus dans l'agenda de ce patient. Rechargez la page.", 409);
      const at = Date.parse(typeof body.at === 'string' ? body.at : '');
      if (!ref || !texts.motif) return bad('Écrivez au moins le motif de la consultation');
      const latest = rdv ? addDays(brusselsDate(), VISIT_DAYS) : brusselsDate();
      if (Number.isNaN(at) || at < Date.now() - VISIT_DAYS * 86_400_000 || brusselsDate(new Date(at)) > latest) {
        return bad("Vérifiez la date : pour un autre jour à venir, préparez la consultation depuis son rendez-vous dans l'agenda.");
      }
      if (rdv && !known) {
        const [other] = (await db.Consultation.filter({ rendez_vous_id: rdv.id, cabinet_id: practice }, '-date_consultation', 5)).filter((row: Row) => row.creation_ref !== ref || row.encode_par_id !== user.id);
        if (other) return bad(other.encode_par && other.encode_par_id !== user.id ? `${other.encode_par} a déjà préparé cette consultation.` : 'Cette consultation est déjà préparée ou commencée.', 409);
      }
      const values = { ...texts, ...(rdv && { rendez_vous_id: rdv.id }), medecin_email: doctor.email, date_consultation: new Date(at).toISOString(), last_updated_by: user.email };
      const previousDoctor = known?.medecin_email;
      if (known) {
        if (known.patient_id !== patient.id) return bad('Consultation introuvable', 404);
        if (!isUntouched(known)) return taken();
        // Relu au moment d'écrire : le médecin l'ouvre peut-être à l'instant.
        const { updated } = await db.Consultation.updateMany({ id: known.id, statut: 'Brouillon', draft_data: known.draft_data ?? null }, { $set: values });
        if (!updated) return taken();
        await journal('SERVER_CONSULTATION_CORRECTED_BY_SECRETARIAT', 'Consultation', known.id, { medecin: doctor.email });
        await trace('UPDATE', patient.id, 'Consultation préparée', known.id);
        if (previousDoctor === doctor.email) return Response.json({ id: known.id });
      }
      let consultation = known;
      if (!known) {
        const created = await db.Consultation.create({
          ...values, patient_id: patient.id, cabinet_id: practice, statut: 'Brouillon', encode_par: nameOf(user), encode_par_id: user.id, creation_ref: ref,
        });
        consultation = await keepFirst(db.Consultation, created, { creation_ref: ref, encode_par_id: user.id });
        if (consultation.id !== created.id) return Response.json({ id: consultation.id });
        await journal('SERVER_CONSULTATION_BY_SECRETARIAT', 'Consultation', created.id, { medecin: doctor.email });
        await trace('CREATE', patient.id, 'Consultation préparée', created.id);
      }
      // Une visite à venir se voit dans l'agenda du médecin : une alerte par patient le noierait.
      if (rdv && brusselsDate(new Date(at)) >= brusselsDate()) return Response.json({ id: consultation.id });
      await db.Notification.create({
        recipient_email: doctor.email, type: 'general', read: false, archived: false, title: 'Consultation à terminer',
        message: `${patientNameOf(patient)}, préparée par ${nameOf(user)}. Relisez-la, puis enregistrez-la.`,
        link: `Patients?patient=${patient.id}&action=consultation&reprise=${consultation.id}`,
        related_entity_type: 'Patient', related_entity_id: patient.id, patient_id: patient.id, patient_name: patientNameOf(patient), action_required: true,
      }).catch((error: Error) => console.error('Médecin non prévenu:', error?.message));
      return Response.json({ id: consultation.id });
    }

    const doctors = await doctorsFor(db, user);
    if (body.action === 'doctors' || body.action === 'ask_mandate') {
      const others: Row[] = (await db.User.filter({ cabinet_id: practice, cabinet_membre: 'oui' }, 'full_name', 200))
        .filter((person: Row) => isBiller(user) && isDoctor(person) && !doctors.some(({ id }) => id === person.id));
      if (body.action === 'doctors') {
        const trainees = await traineesOf(db, doctors.map(({ id }) => id));
        return Response.json({ doctors: doctors.map((doctor) => ({
          ...pick(withChosenName(doctor), DOCTOR_FIELDS), trainees: trainees.filter(({ supervisorId }) => supervisorId === doctor.id).map(({ person }) => ({ id: person.id, full_name: nameOf(person), email: person.email })),
        })), others: others.map((doctor) => ({ id: doctor.id, full_name: nameOf(doctor) })) });
      }
      const doctor = others.find(({ id }) => id === asId(body.doctor_id));
      if (!doctor) return bad('Choisissez un médecin de votre cabinet qui ne vous a pas encore autorisé', 404);
      const asked: Row[] = await db.Notification.filter({ recipient_email: doctor.email, type: 'general', related_entity_id: user.id }, '-created_date', 1);
      if (asked[0] && Date.now() - Date.parse(asked[0].created_date) < ASK_AGAIN_MS) return Response.json({ asked: true, already: true });
      await db.Notification.create({
        recipient_email: doctor.email, type: 'general', read: false, archived: false, title: 'Demande pour facturer en votre nom',
        message: `${nameOf(user)} demande à voir vos attestations et à les envoyer aux mutuelles. Vous décidez dans votre profil, sous « Secrétariat qui facture pour vous ».`,
        link: 'ProfilMedecin?onglet=cabinet', related_entity_id: user.id, action_required: true,
      });
      await journal('SERVER_BILLING_MANDATE_ASKED', 'User', doctor.id, { medecin: doctor.email });
      return Response.json({ asked: true });
    }
    if (!doctors.length) return forbidden(NOT_ALLOWED);
    const doctorOf = (invoice: Row) => doctors.find(({ id }) => id === doctorIdOf(invoice));
    const rightsOf = (patientId: string): Promise<Row[][]> => Promise.all([
      db.Assurabilite.filter({ patient_id: patientId, cabinet_id: practice }, '-last_checked_at', 1),
      db.DMG.filter({ patient_id: patientId, cabinet_id: practice }, '-created_date', 50),
    ]);
    const view = (invoice: Row) => ({ ...pick(invoice, INVOICE_FIELDS), medecin_id: doctorIdOf(invoice), medecin_nom: nameOf(doctorOf(invoice) || {}) });
    /** Facture du cabinet, au nom d'un médecin qui autorise l'appelant. */
    const readInvoice = async (value: unknown): Promise<Row | null> => {
      const invoice = await db.Invoice.get(asId(value)).catch(() => null);
      return invoice && invoice.cabinet_id === practice && doctorOf(invoice) ? invoice : null;
    };

    /** Visite terminée chez un médecin qui autorise l'appelant, ou chez son assistant : à qui l'attester. */
    const billedFor = async (): Promise<(visit: Row) => { doctor: Row; trainee?: Row } | null> => {
      const trainees = await traineesOf(db, doctors.map(({ id }) => id));
      return (visit) => {
        const doctor = doctors.find(({ email }) => email === visit.medecin_email);
        if (doctor) return { doctor };
        const link = trainees.find(({ person }) => person.email === visit.medecin_email);
        const supervisor = link && doctors.find(({ id }) => id === link.supervisorId);
        return supervisor ? { doctor: supervisor, trainee: link.person } : null;
      };
    };
    const FINISHED = { cabinet_id: practice, statut: { $in: ['Completee', 'Verrouillee'] } };
    const readVisit = async (value: unknown) => {
      const [visit] = asId(value) ? await db.Consultation.filter({ id: asId(value), ...FINISHED }, '-date_consultation', 1) : [];
      const billed = visit && (await billedFor())(visit);
      return billed ? { visit, ...billed } : null;
    };

    const paymentsOf = async (invoice: Row): Promise<Row[]> =>
      (await db.Payment.filter({ invoice_id: invoice.id }, 'created_date', 200)).filter((payment: Row) => doctorIdOf(payment) === doctorIdOf(invoice));
    const sumOf = (payments: Row[]) => payments.reduce((sum, payment) => sum + (payment.amount || 0), 0);
    /**
     * Note que le patient a payé tout ce qu'il doit ; rien s'il ne doit rien. Le paiement s'écrit d'abord, puis la
     * facture, seulement si elle n'a pas bougé depuis sa lecture : deux postes, ou un essai relancé après une
     * coupure, ne comptent jamais le montant deux fois.
     */
    const pay = async (invoice: Row, method: string, ref: string): Promise<Row> => {
      const before = await paymentsOf(invoice);
      const paid = invoice.amount_paid || 0;
      const earlier = before.find((payment) => payment.creation_ref === ref);
      const owed = patientDueOf(invoice);
      // Déjà compté, même si le médecin a changé le total depuis.
      if (owed <= 0 || (earlier && sumOf(before) <= paid)) return invoice;
      // Paiement resté sans facture à jour, d'un essai interrompu : il est repris, pas doublé.
      const pending = earlier || (sumOf(before) === paid + owed && before.find((payment) => payment.amount === owed));
      const amount = pending ? Math.min(pending.amount, owed) : owed;
      const due = balanceOf(invoice) - amount;
      const mine = pending || await db.Payment.create({
        cabinet_id: practice, medecin_id: doctorIdOf(invoice), encode_par: nameOf(user), creation_ref: ref, invoice_id: invoice.id, patient_id: invoice.patient_id,
        amount, payment_method: method, payment_date: brusselsDate(), payment_type: due > 0 ? 'PARTIAL' : 'FULL',
        reference: '', notes: '', reconciled: true, reconciled_by: user.email, reconciled_at: new Date().toISOString(),
      });
      const changes = {
        amount_paid: paid + amount, amount_due: due, status: statusOncePaid(invoice, due),
        ...(due <= 0 && { paid_at: new Date().toISOString() }),
      };
      const { updated } = await db.Invoice.updateMany({ id: invoice.id, status: invoice.status, amount_paid: invoice.amount_paid ?? null }, { $set: changes });
      if (updated) {
        await journal('SERVER_PAYMENT_BY_SECRETARIAT', 'Invoice', invoice.id, { medecin: doctorOf(invoice)?.email, montant: amount, mode: method });
        await trace('UPDATE', invoice.patient_id, 'Paiement', invoice.id);
        return { ...invoice, ...changes };
      }
      const now: Row = await db.Invoice.get(invoice.id);
      if (sumOf(await paymentsOf(now)) > (now.amount_paid || 0)) await db.Payment.delete(mine.id).catch(() => null);
      return now;
    };

    switch (body.action) {
      case 'patient_status': {
        const patient = await readPatient(body.patient_id);
        if (!patient) return bad('Dossier introuvable', 404);
        const [[insured], dmgs] = await rightsOf(patient.id);
        return Response.json({
          noted: pick(patient, NOTED_FIELDS),
          ...(insured && { insured: { ...pick(insured, INSURED_FIELDS), special_rights: (insured.special_rights || []).filter(isPreferentialRight) } }),
          // Les actifs, sinon le dernier : il suffit à savoir qu'il n'y en a plus.
          dmgs: (dmgs.some((dmg: Row) => dmg.statut === 'ACTIF') ? dmgs.filter((dmg: Row) => dmg.statut === 'ACTIF') : dmgs.slice(0, 1)).map((dmg: Row) => pick(dmg, DMG_FIELDS)),
        });
      }

      case 'note_status': {
        const patient = await readPatient(body.patient_id);
        if (!patient) return bad('Dossier introuvable', 404);
        const noted = {
          ...(typeof body.bim === 'boolean' && { bim: body.bim, bim_note_le: brusselsDate() }),
          ...(typeof body.dmg_au_cabinet === 'boolean' && { dmg_au_cabinet: body.dmg_au_cabinet }),
          ...(typeof body.dmg_generaliste === 'boolean' && { dmg_generaliste: body.dmg_generaliste }),
        };
        if (!Object.keys(noted).length) return bad('Rien à noter');
        await db.Patient.update(patient.id, noted);
        await journal('SERVER_BILLING_STATUS_NOTED', 'Patient', patient.id, { champs: Object.keys(noted) });
        await trace('UPDATE', patient.id, 'Statut BIM et DMG', patient.id);
        return Response.json({ noted });
      }

      case 'refused_count':
      case 'invoices': {
        const patientId = body.patient_id === undefined ? null : asId(body.patient_id);
        if (patientId === '') return bad('Dossier introuvable', 404);
        const ids = doctors.map(({ id }) => id);
        const found: Row[] = await db.Invoice.filter({
          cabinet_id: practice, $or: [{ medecin_id: { $in: ids } }, { created_by_id: { $in: ids } }],
          ...(patientId ? { patient_id: patientId } : { invoice_date: { $gte: addDays(brusselsDate(), -365) } }),
        }, '-invoice_date', MAX_INVOICES);
        const theirs = found.filter(doctorOf);
        if (body.action === 'refused_count') return Response.json({ count: theirs.filter(isRefused).length });
        // Une facture réglée depuis longtemps ne sert plus au secrétariat : il la retrouve dans la fiche du patient.
        const recent = addDays(brusselsDate(), -RECENT_DAYS);
        const isUseful = (invoice: Row) => !!patientId || invoice.invoice_date >= recent || patientDueOf(invoice) > 0 || isRefused(invoice) || invoice.status === 'PENDING';
        return Response.json({ invoices: theirs.filter(isUseful).map(view) });
      }

      case 'to_bill': {
        const from = addDays(brusselsDate(), -TO_BILL_DAYS);
        const forWhom = await billedFor();
        const recent: Row[] = await db.Consultation.filter({ ...FINISHED, date_consultation: { $gte: `${from}T00:00:00.000Z` }, facture_id: { $in: [null, ''] }, sans_facture: { $in: [null, ''] } }, '-date_consultation', 500);
        const visits = recent.flatMap((visit) => { const billed = forWhom(visit); return billed && !visit.import_ref ? [{ visit, day: brusselsDate(new Date(visit.date_consultation)), ...billed }] : []; });
        const ids = [...new Set(visits.map(({ visit }) => visit.patient_id))];
        const [patients, invoices]: Row[][] = ids.length ? await Promise.all([
          db.Patient.filter({ id: { $in: ids }, cabinet_id: practice }, 'created_date', 500),
          db.Invoice.filter({ patient_id: { $in: ids }, cabinet_id: practice, invoice_date: { $gte: from }, status: { $ne: 'CANCELLED' } }, '-invoice_date', MAX_INVOICES),
        ]) : [[], []];
        const isBilled = ({ visit, day, doctor, trainee }: { visit: Row; day: string; doctor: Row; trainee?: Row }) => invoices.some((invoice) =>
          invoice.patient_id === visit.patient_id && invoice.invoice_date?.slice(0, 10) === day && [doctor.id, trainee?.id].includes(doctorIdOf(invoice)));
        return Response.json({ visits: visits.filter((each) => patients.some(({ id }) => id === each.visit.patient_id) && !isBilled(each)).map(({ visit, doctor, trainee }) => ({
          id: visit.id, patient_id: visit.patient_id, patient_name: patientNameOf(patients.find(({ id }) => id === visit.patient_id)!), date_consultation: visit.date_consultation,
          doctor_id: doctor.id, medecin_nom: nameOf(trainee || doctor), ...(trainee && { trainee_id: trainee.id }),
        })) });
      }

      case 'no_bill': {
        const found = await readVisit(body.consultation_id);
        if (!found) return bad('Visite introuvable', 404);
        await db.Consultation.update(found.visit.id, { sans_facture: nameOf(user) });
        await journal('SERVER_VISIT_NOT_BILLED', 'Consultation', found.visit.id, { medecin: found.doctor.email });
        return Response.json({ id: found.visit.id });
      }

      case 'bill': {
        const doctor = doctors.find(({ id }) => id === asId(body.doctor_id));
        if (!doctor) return forbidden("Ce médecin ne vous autorise pas à facturer en son nom");
        const visitId = asId(body.consultation_id);
        const found = visitId ? await readVisit(visitId) : null;
        if (visitId && (!found || found.visit.patient_id !== asId(body.patient_id) || found.doctor.id !== doctor.id)) return bad('Visite introuvable', 404);
        const traineeId = found ? found.trainee?.id || '' : asId(body.trainee_id);
        const trainee = traineeId ? (await traineesOf(db, [doctor.id])).find(({ person }) => person.id === traineeId)?.person : null;
        if (traineeId && !trainee) return bad("Ce médecin n'est pas l'assistant de celui au nom de qui vous facturez", 409);
        const patient = await readPatient(body.patient_id);
        if (!patient) return bad('Ce dossier n\'est pas partagé dans le cabinet : seul son médecin peut le facturer', 404);
        const lines = readLines(body.lines);
        const ref = asId(body.ref);
        const { type, payment_method: method } = body;
        const total = lines?.reduce((sum, line) => sum + line.amount, 0) ?? 0;
        const insurance = type === 'EFACT' ? cents(body.insurance_contribution) : 0;
        if (!lines || !ref || !['EFACT', 'EATTEST', 'PAPER'].includes(type) || !PAYMENTS.has(method)
          || insurance === null || insurance > total || total > MAX_CENTS) return bad("L'attestation est incomplète");

        // Un frais fixe doit exister dans la liste du cabinet, et la mutuelle ne le paie pas.
        const extras = [...new Set(lines.map((line) => line.nomenclature_code).filter((code) => !isOfficial(code)))];
        const fixed: Row[] = extras.length ? await db.MemoCode.filter({ code: { $in: extras }, is_active: true }, 'code', 200) : [];
        if (extras.some((code) => !fixed.some((memo) => memo.code === code))) return bad('Un des codes est inconnu');
        const unlisted = [...new Set(lines.map((line) => line.nomenclature_code).filter((code) => isOfficial(code) && !isKnownCode(code)))];
        const added: Row[] = unlisted.length ? await db.NomenCode.filter({ code: { $in: unlisted } }, 'code', 200) : [];
        const invented = unlisted.find((code) => !added.some((row) => row.code === code));
        if (invented) return bad(`Le code ${invented} n'est dans aucune liste. Vérifiez-le : le médecin peut le facturer lui-même.`, 409);
        if (insurance > lines.filter((line) => isOfficial(line.nomenclature_code)).reduce((sum, line) => sum + line.amount, 0)) return bad("L'attestation est incomplète");

        const [known] = await db.Invoice.filter({ creation_ref: ref, encode_par_id: user.id }, 'created_date', 1);
        // Une référence ne sert qu'à terminer sa propre attestation, jamais à en changer le médecin ou le patient.
        if (known && (known.cabinet_id !== practice || known.medecin_id !== doctor.id || known.patient_id !== patient.id)) return bad("Cette attestation n'est plus modifiable. Fermez cette fenêtre et recommencez.", 409);
        // L'attestation porte la date de la prestation, pas celle où on l'encode.
        const today = found ? brusselsDate(new Date(found.visit.date_consultation)) : brusselsDate();
        const values = {
          cabinet_id: practice, medecin_id: doctor.id, encode_par: nameOf(user), encode_par_id: user.id, provider_id: doctor.email,
          medecin_nom: nameOf(doctor), medecin_inami: doctor.numero_inami || '', ...(trainee && internshipFields(doctor, trainee)),
          patient_id: patient.id, patient_name: patientNameOf(patient), type, payment_method: method, status: type === 'EFACT' ? 'PENDING' : 'NOT_SENT',
          invoice_date: today, subtotal: total, total_amount: total, amount_paid: 0, amount_due: total,
          patient_contribution: total - insurance, insurance_contribution: insurance, oa_name: patient.mutuelle || '',
          invoice_lines: lines.map((line, index) => ({
            id: `line-${index}`, description: line.nomenclature_label, nomenclature_code: line.nomenclature_code,
            quantity: line.quantity, unit_price: line.unit_price, amount: line.amount, vat_rate: 0,
          })),
          ...(method === 'PAYCONIQ' && { payconiq_reference: asText(body.payconiq_reference, 30) }),
        };
        const isSame = known && known.type === type && known.payment_method === method && known.insurance_contribution === insurance
          && linesKey(known.invoice_lines || []) === linesKey(values.invoice_lines);
        const content = { medecin: doctor.email, total, part_mutuelle: insurance };
        // Ce que la fiche du patient dit l'emporte ; le reste (envoyé par son généraliste, trajet de soins…) vient de la saisie.
        const declared: Situation = Object.fromEntries(FLAGS.map((flag) => [flag, body.situation?.[flag] === true]));
        const [[insured], dmgs] = await rightsOf(patient.id);
        const { refusal, unverified } = await verdictOn(db, lines.map((line) => ({ code: line.nomenclature_code, price: line.unit_price, quantity: line.quantity })), {
          day: today, birthDate: patient.birthDate, isConventioned: doctor.is_conventionne !== false, insurance,
          situation: { ...declared, ...knownSituation({ patient, insured, dmgs, doctorInami: doctor.numero_inami, day: today }).situation },
        });
        // Déjà enregistrée telle quelle : une réponse perdue se retrouve, même si un tarif a changé entre-temps.
        // 409 : un refus expliqué, que l'app ne note pas comme une panne.
        if (refusal && !isSame) return bad(refusal, 409);
        let invoice: Row = known;
        if (known && !isSame) {
          // Réponse perdue, puis correction dans la même fenêtre : la dernière saisie compte, si personne n'y a touché.
          const isFresh = Date.now() - Date.parse(known.created_date) < RETRY_MS && !known.amount_paid && !known.sent_at;
          const { updated } = isFresh
            ? await db.Invoice.updateMany({ id: known.id, status: known.status, amount_paid: 0, total_amount: known.total_amount }, { $set: values }) : { updated: 0 };
          if (!updated) return bad("Cette attestation est déjà enregistrée. Fermez cette fenêtre : elle est dans Facturation.", 409);
          invoice = { ...known, ...values };
          await journal('SERVER_INVOICE_CORRECTED_BY_SECRETARIAT', 'Invoice', known.id, { ...content, total_avant: known.total_amount, part_mutuelle_avant: known.insurance_contribution });
          for (const line of await db.InvoiceLine.filter({ invoice_id: known.id }, 'created_date', MAX_LINES)) await db.InvoiceLine.delete(line.id);
        } else if (!known) {
          const number = `FAC-${today.replaceAll('-', '')}-${crypto.randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase()}`;
          const created = await db.Invoice.create({ ...values, invoice_number: number, creation_ref: ref });
          invoice = await keepFirst(db.Invoice, created, { creation_ref: ref, encode_par_id: user.id });
          // La même demande est déjà en train d'aboutir : elle s'occupe des lignes et du paiement.
          if (invoice.id !== created.id) return Response.json({ invoice: view(invoice), unverified });
          await journal('SERVER_INVOICE_BY_SECRETARIAT', 'Invoice', invoice.id, content);
          await trace('CREATE', patient.id, 'Attestation', invoice.id);
        }
        // La facture contient déjà ses lignes : un échec ici ne doit pas inciter à facturer une seconde fois.
        if (!isSame) await db.InvoiceLine.bulkCreate(lines.map((line, index) => ({
          ...line, cabinet_id: practice, medecin_id: doctor.id, invoice_id: invoice.id, date_prestation: today, creation_ref: `${ref}-${index}`,
        }))).catch((error: Error) => console.error('Lignes détaillées non enregistrées:', error?.message));
        if (found) await db.Consultation.update(found.visit.id, { facture_id: invoice.id });
        if (body.paid === true) invoice = await pay(invoice, PAYMENTS.get(method)!, `${ref}-paiement`);
        return Response.json({ invoice: view(invoice), unverified });
      }

      case 'pay': {
        const invoice = await readInvoice(body.invoice_id);
        if (!invoice) return bad('Attestation introuvable', 404);
        const ref = asId(body.ref);
        if (!ref || !RECEIVED.includes(body.method)) return bad('Choisissez comment le patient a payé');
        const isRetry = (await paymentsOf(invoice)).some((payment) => payment.creation_ref === ref);
        if (!isRetry && patientDueOf(invoice) !== body.amount) return bad('Le montant à payer a changé. Fermez, puis rouvrez cette fenêtre.', 409);
        return Response.json({ invoice: view(await pay(invoice, body.method, ref)) });
      }

      case 'send': {
        const waiting = await readWaiting(db, { cabinet_id: practice });
        if (!waiting) return bad('Choisissez les attestations à envoyer');
        return Response.json(await sendInvoices({
          db, entities: db, waiting: waiting.filter(doctorOf), doctorOf,
          sender: nameOf(user), stamp: { cabinet_id: practice, encode_par: nameOf(user) }, batchNumber: '',
          journal: (id, details) => journal('SERVER_INVOICES_SENT_BY_SECRETARIAT', 'InvoiceBatch', id, details),
        }));
      }

      case 'cancel': {
        const invoice = await readInvoice(body.invoice_id);
        if (!invoice || invoice.encode_par_id !== user.id) return bad('Vous ne pouvez annuler que vos propres attestations. Demandez au médecin.', 404);
        if (brusselsDate(new Date(invoice.created_date)) !== brusselsDate() || invoice.sent_at) return bad("Cette attestation est déjà envoyée ou date d'un autre jour : demandez au médecin de l'annuler.", 409);
        const payments = await paymentsOf(invoice);
        if (payments.some((payment) => payment.reconciled_by !== user.email)) return bad("Une autre personne a noté un paiement sur cette attestation : demandez au médecin de l'annuler.", 409);
        const { updated } = await db.Invoice.updateMany(
          { id: invoice.id, status: { $in: ['PENDING', 'NOT_SENT', 'PAID', 'PARTIAL', 'CANCELLED'] }, amount_paid: invoice.amount_paid ?? null },
          { $set: { status: 'CANCELLED', amount_paid: 0, amount_due: 0, paid_at: null } },
        );
        if (!updated) return bad('Cette attestation vient de changer. Rechargez la page.', 409);
        // Sa visite revient dans « À facturer ».
        await db.Consultation.updateMany({ facture_id: invoice.id }, { $set: { facture_id: '' } });
        // Relancé après une coupure, il termine de retirer les paiements.
        for (const payment of payments) await db.Payment.delete(payment.id);
        const refunds = payments.map(({ amount, payment_method: mode }) => ({ montant: amount, mode }));
        await journal('SERVER_INVOICE_CANCELLED_BY_SECRETARIAT', 'Invoice', invoice.id, { medecin: doctorOf(invoice)?.email, total: invoice.total_amount, paiements_retires: refunds });
        if (refunds.length) {
          // De l'argent noté comme reçu disparaît : son médecin doit le savoir.
          await db.Notification.create({
            recipient_email: doctorOf(invoice)!.email, type: 'general', read: false, archived: false, title: 'Attestation payée, puis annulée',
            message: `${nameOf(user)} a annulé une attestation de ${(invoice.total_amount / 100).toFixed(2).replace('.', ',')} € déjà payée aujourd'hui.`, link: 'Facturation',
          }).catch((error: Error) => console.error('Médecin non prévenu:', error?.message));
        }
        await trace('UPDATE', invoice.patient_id, 'Attestation annulée', invoice.id);
        return Response.json({ invoice: view({ ...invoice, status: 'CANCELLED', amount_paid: 0, amount_due: 0 }) });
      }

      default:
        return bad('Action non reconnue');
    }
  } catch (error) {
    return serverError('secretariat', error);
  }
}
