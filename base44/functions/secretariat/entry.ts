import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { forbidden, isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { addDays, brusselsDate } from '../../shared/brussels.ts';
import { asId, asText, readBody } from '../../shared/input.ts';
import { doctorIdOf, doctorsFor, ELECTRONIC, balanceOf, isSecretary, patientDueOf, setMandate, statusOncePaid } from '../../shared/officeBilling.ts';
import { isMember } from '../../shared/practice.ts';

/**
 * Le secrétariat facture au nom d'un médecin qui l'y autorise, et prépare ses ordonnances sans en faire.
 *
 * Il ne lit ni n'écrit aucune facture directement : les règles de Invoice le lui refusent. Tout passe par
 * ici, où l'autorisation, le cabinet et les montants sont revérifiés à chaque demande.
 *
 * Médecin :
 *  - mandates       : le secrétariat de son cabinet, et qui facture pour lui
 *  - set_mandate    : autorise une personne, ou l'arrête
 *  - answer_renewal : répond à une demande d'ordonnance transmise, et prévient qui l'a transmise
 * Secrétariat :
 *  - doctors        : médecins pour qui il facture, avec ce qui figure sur un reçu
 *  - patient_status : BIM, DMG et assurance d'un patient, qui décident du prix
 *  - note_status    : note BIM ou DMG dans la fiche
 *  - invoices       : factures de ces médecins depuis un an
 *  - bill           : crée une attestation, et note le paiement s'il est fait
 *  - pay            : note le paiement d'une attestation existante
 *  - send           : classe des attestations comme transmises (MyCareNet n'est pas encore relié)
 *  - cancel         : annule le jour même une attestation qu'il a encodée
 *  - ask_renewal    : transmet une demande d'ordonnance ; seul le médecin prescrit
 */

const bad = (error: string, status = 400) => Response.json({ error }, { status });
const NOT_ALLOWED = 'Aucun médecin ne vous autorise à facturer en son nom';
/** Ce qu'il faut du médecin pour calculer et imprimer, et rien d'autre de son compte. */
const DOCTOR_FIELDS = [
  'id', 'full_name', 'email', 'specialite', 'numero_inami', 'is_conventionne', 'accredite', 'iban',
  'prestations_habituelles', 'mode_paiement_habituel',
];
const INVOICE_FIELDS = [
  'id', 'invoice_number', 'patient_id', 'patient_name', 'type', 'payment_method', 'status', 'oa_code', 'oa_name', 'oa_response', 'oa_error_code',
  'invoice_lines', 'subtotal', 'total_amount', 'amount_paid', 'amount_due', 'patient_contribution', 'insurance_contribution', 'invoice_date', 'due_date',
  'paid_at', 'sent_at', 'payment_terms', 'payconiq_reference', 'encode_par', 'encode_par_id',
];
const INSURED_FIELDS = ['oa_name', 'insurance_period_end', 'special_rights', 'last_checked_at'];
const DMG_FIELDS = ['statut', 'date_expiration', 'medecin_dmg_nihii'];
const NOTED_FIELDS = ['bim', 'bim_note_le', 'dmg_au_cabinet', 'dmg_generaliste'];
/** Mode de paiement d'une attestation, et celui de l'encaissement. */
const PAYMENTS = new Map([['CARD', 'CARD'], ['CASH', 'CASH'], ['BANK', 'BANK_TRANSFER'], ['PAYCONIQ', 'BANK_TRANSFER']]);
const RECEIVED = [...new Set(PAYMENTS.values())];
const MAX_LINES = 30;
const MAX_CENTS = 10_000_00;
const MAX_INVOICES = 1000;
const MAX_SENT = 200;

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
const pick = (row: Row, fields: string[]): Row => Object.fromEntries(fields.filter((field) => row[field] !== undefined).map((field) => [field, row[field]]));
const cents = (value: unknown): number | null => (Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_CENTS ? value as number : null);
const nameOf = (user: Row): string => user.full_name || user.email;
const patientNameOf = (patient: Row): string => {
  const name = patient.name?.find?.((n: Row) => n.use === 'official') || patient.name?.[0];
  return `${(name?.given || []).join(' ')} ${name?.family || ''}`.trim();
};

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

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await sessionUser(base44);
    if (!user) return bad('Non autorisé', 401);
    if (!isMember(user)) return forbidden('Il faut travailler dans un cabinet');

    const db = base44.asServiceRole.entities;
    const body = await readBody(req);
    const practice = user.cabinet_id;
    const journal = (action: string, entity: string, id: string, details: unknown) => db.AuditLog.create({
      cabinet_id: practice, user_email: user.email, action, target_entity: entity, target_id: id,
      details: JSON.stringify(details), timestamp: new Date().toISOString(),
    });

    if (body.action === 'mandates' || body.action === 'set_mandate') {
      if (!isDoctor(user)) return forbidden();
      const office: Row[] = (await db.User.filter({ cabinet_id: practice, cabinet_membre: 'oui' }, 'full_name', 200)).filter(isSecretary);
      if (body.action === 'mandates') {
        const active: Row[] = await db.BillingMandate.filter({ medecin_id: user.id, cabinet_id: practice, statut: 'active' }, 'debut', 200);
        return Response.json({
          people: office.map((person) => ({ id: person.id, full_name: nameOf(person), since: active.find((m) => m.secretaire_id === person.id)?.debut || null })),
        });
      }
      const person = office.find(({ id }) => id === asId(body.secretary_id));
      if (!person) return bad('Cette personne ne fait pas partie du secrétariat de votre cabinet', 404);
      const isOn = body.on === true;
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
      const [prescription] = prescriptionId ? await base44.entities.Prescription.filter({ id: prescriptionId, patient_id: request.patient_id }) : [];
      if (body.accepted === true && !prescription) return bad("Enregistrez d'abord l'ordonnance");
      const status = body.accepted === true ? 'APPROVED' : 'DENIED';
      const note = asText(body.note, 500);
      await db.PrescriptionRenewalRequest.update(request.id, {
        status, physician_decision: { decision: status, reviewed_by: user.email, reviewed_at: new Date().toISOString(), notes: note },
        ...(prescription ? { final_prescription_id: prescription.id } : { denial_reason: note }),
      });
      await journal('SERVER_RENEWAL_ANSWERED', 'PrescriptionRenewalRequest', request.id, { reponse: status });
      const [sender, patient] = await Promise.all([request.transmise_par_id, request.patient_id].map((id, i) => db[i ? 'Patient' : 'User'].get(id).catch(() => null)));
      if (sender && patient && isMember(sender) && sender.cabinet_id === practice) {
        // Ni médicament, ni motif médical : le secrétariat sait seulement quoi dire au patient.
        await db.Notification.create({
          recipient_email: sender.email, type: 'general', read: false, archived: false, title: prescription ? 'Ordonnance faite' : 'Ordonnance refusée',
          message: `${patientNameOf(patient)} : ${prescription ? `Dr ${nameOf(user)} a fait l'ordonnance.` : `Dr ${nameOf(user)} ne fait pas l'ordonnance.`}${note ? ` ${note}` : ''}`,
          link: `Patients?patient=${patient.id}`, patient_id: patient.id, patient_name: patientNameOf(patient),
        }).catch((error: Error) => console.error('Secrétariat non prévenu:', error?.message));
      }
      return Response.json({ status });
    }

    if (!isSecretary(user)) return forbidden('Réservé au secrétariat');

    /** Dossier partagé du cabinet. Un patient qui refuse le partage ne se facture que par son médecin. */
    const readPatient = async (value: unknown): Promise<Row | null> => {
      const patient = await db.Patient.get(asId(value)).catch(() => null);
      return patient && patient.cabinet_id === practice ? patient : null;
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
      const request = await db.PrescriptionRenewalRequest.create({
        // Un nom, pas un e-mail : l'adresse ouvrirait la demande, et la décision, à qui l'a transmise.
        patient_id: patient.id, requested_at: new Date().toISOString(), requested_by: `${nameOf(user)} (secrétariat)`, transmise_par_id: user.id, medecin_email: doctor.email,
        status: 'PENDING', priority: isUrgent ? 'URGENT' : 'NORMAL', medications: [{ nom_produit: wanted }], cabinet_id: practice, creation_ref: ref,
      });
      await journal('SERVER_RENEWAL_ASKED', 'PrescriptionRenewalRequest', request.id, { medecin: doctor.email });
      await db.Notification.create({
        recipient_email: doctor.email, type: 'prescription_renewal', priority: isUrgent ? 'urgent' : 'normal', read: false, archived: false,
        title: "Demande d'ordonnance", message: `${patientNameOf(patient)}, transmise par ${nameOf(user)}`, link: 'Prescriptions',
        related_entity_type: 'Patient', related_entity_id: patient.id, patient_id: patient.id, patient_name: patientNameOf(patient), action_required: true,
      }).catch((error: Error) => console.error('Médecin non prévenu:', error?.message));
      return Response.json({ id: request.id });
    }

    const doctors = await doctorsFor(db, user);
    if (body.action === 'doctors') return Response.json({ doctors: doctors.map((doctor) => pick(doctor, DOCTOR_FIELDS)) });
    if (!doctors.length) return forbidden(NOT_ALLOWED);
    const doctorOf = (invoice: Row) => doctors.find(({ id }) => id === doctorIdOf(invoice));
    const view = (invoice: Row) => ({ ...pick(invoice, INVOICE_FIELDS), medecin_id: doctorIdOf(invoice), medecin_nom: nameOf(doctorOf(invoice) || {}) });
    /** Facture du cabinet, au nom d'un médecin qui autorise l'appelant. */
    const readInvoice = async (value: unknown): Promise<Row | null> => {
      const invoice = await db.Invoice.get(asId(value)).catch(() => null);
      return invoice && invoice.cabinet_id === practice && doctorOf(invoice) ? invoice : null;
    };

    /**
     * Note que le patient a payé tout ce qu'il doit ; rien s'il ne doit rien. La connexion peut tomber entre le
     * paiement et la facture : la même référence termine ce qui était commencé, sans compter le montant deux fois.
     */
    const pay = async (invoice: Row, method: string, ref: string): Promise<Row> => {
      const payments: Row[] = await db.Payment.filter({ invoice_id: invoice.id }, 'created_date', 200);
      const recorded = payments.reduce((sum, payment) => sum + (payment.amount || 0), 0);
      const earlier = payments.find((payment) => payment.creation_ref === ref);
      if (earlier && recorded <= (invoice.amount_paid || 0)) return invoice;
      const amount = earlier?.amount ?? patientDueOf(invoice);
      if (amount <= 0) return invoice;
      const due = balanceOf(invoice) - amount;
      if (!earlier) {
        await db.Payment.create({
          cabinet_id: practice, medecin_id: doctorIdOf(invoice), encode_par: nameOf(user), creation_ref: ref, invoice_id: invoice.id, patient_id: invoice.patient_id,
          amount, payment_method: method, payment_date: brusselsDate(), payment_type: due > 0 ? 'PARTIAL' : 'FULL',
          reference: '', notes: '', reconciled: true, reconciled_by: user.email, reconciled_at: new Date().toISOString(),
        });
      }
      const changes = {
        amount_paid: (invoice.amount_paid || 0) + amount, amount_due: due, status: statusOncePaid(invoice, due),
        ...(due <= 0 && { paid_at: new Date().toISOString() }),
      };
      await db.Invoice.update(invoice.id, changes);
      return { ...invoice, ...changes };
    };

    switch (body.action) {
      case 'patient_status': {
        const patient = await readPatient(body.patient_id);
        if (!patient) return bad('Dossier introuvable', 404);
        const [[insured], dmgs] = await Promise.all([
          db.Assurabilite.filter({ patient_id: patient.id }, '-last_checked_at', 1), db.DMG.filter({ patient_id: patient.id }, '-created_date', 50),
        ]);
        return Response.json({
          noted: pick(patient, NOTED_FIELDS), ...(insured && { insured: pick(insured, INSURED_FIELDS) }), dmgs: dmgs.map((dmg: Row) => pick(dmg, DMG_FIELDS)),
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
        await journal('SERVER_BILLING_STATUS_NOTED', 'Patient', patient.id, noted);
        return Response.json({ noted });
      }

      case 'invoices': {
        const patientId = body.patient_id === undefined ? null : asId(body.patient_id);
        if (patientId === '') return bad('Dossier introuvable', 404);
        const ids = doctors.map(({ id }) => id);
        const found: Row[] = await db.Invoice.filter({
          cabinet_id: practice, $or: [{ medecin_id: { $in: ids } }, { created_by_id: { $in: ids } }],
          ...(patientId ? { patient_id: patientId } : { invoice_date: { $gte: addDays(brusselsDate(), -365) } }),
        }, '-invoice_date', MAX_INVOICES);
        return Response.json({ invoices: found.filter(doctorOf).map(view) });
      }

      case 'bill': {
        const doctor = doctors.find(({ id }) => id === asId(body.doctor_id));
        if (!doctor) return forbidden("Ce médecin ne vous autorise pas à facturer en son nom");
        const patient = await readPatient(body.patient_id);
        if (!patient) return bad('Ce dossier n\'est pas partagé dans le cabinet : seul son médecin peut le facturer', 404);
        const lines = readLines(body.lines);
        const ref = asId(body.ref);
        const { type, payment_method: method } = body;
        const total = lines?.reduce((sum, line) => sum + line.amount, 0) ?? 0;
        const insurance = type === 'EFACT' ? cents(body.insurance_contribution) : 0;
        if (!lines || !ref || !['EFACT', 'EATTEST', 'PAPER'].includes(type) || !PAYMENTS.has(method)
          || insurance === null || insurance > total || total > MAX_CENTS) return bad("L'attestation est incomplète");

        const [known] = await db.Invoice.filter({ creation_ref: ref, encode_par_id: user.id }, 'created_date', 1);
        const today = brusselsDate();
        const values = {
          cabinet_id: practice, medecin_id: doctor.id, encode_par: nameOf(user), encode_par_id: user.id, provider_id: doctor.email,
          patient_id: patient.id, patient_name: patientNameOf(patient), type, payment_method: method, status: type === 'EFACT' ? 'PENDING' : 'NOT_SENT',
          invoice_date: today, subtotal: total, total_amount: total, amount_paid: 0, amount_due: total,
          patient_contribution: total - insurance, insurance_contribution: insurance, oa_name: patient.mutuelle || '',
          invoice_lines: lines.map((line, index) => ({
            id: `line-${index}`, description: line.nomenclature_label, nomenclature_code: line.nomenclature_code,
            quantity: line.quantity, unit_price: line.unit_price, amount: line.amount, vat_rate: 0,
          })),
          ...(method === 'PAYCONIQ' && { payconiq_reference: asText(body.payconiq_reference, 30) }),
        };
        let invoice: Row = known;
        const lineQuery = () => db.InvoiceLine.filter({ invoice_id: invoice.id }, 'created_date', MAX_LINES);
        if (known) {
          // Réponse perdue, puis correction dans la même fenêtre : la dernière saisie compte, sauf si l'argent est déjà noté.
          if (known.invoice_date !== today || known.amount_paid || known.sent_at || known.status === 'CANCELLED') return Response.json({ invoice: view(known) });
          await db.Invoice.update(known.id, values);
          invoice = { ...known, ...values };
          for (const line of await lineQuery()) await db.InvoiceLine.delete(line.id);
        } else {
          const number = `FAC-${today.replaceAll('-', '')}-${crypto.randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase()}`;
          invoice = await db.Invoice.create({ ...values, invoice_number: number, creation_ref: ref });
          await journal('SERVER_INVOICE_BY_SECRETARIAT', 'Invoice', invoice.id, { medecin: doctor.email });
        }
        // La facture contient déjà ses lignes : un échec ici ne doit pas inciter à facturer une seconde fois.
        await db.InvoiceLine.bulkCreate(lines.map((line, index) => ({
          ...line, cabinet_id: practice, medecin_id: doctor.id, invoice_id: invoice.id, date_prestation: today, creation_ref: `${ref}-${index}`,
        }))).catch((error: Error) => console.error('Lignes détaillées non enregistrées:', error?.message));
        if (body.paid === true) invoice = await pay(invoice, PAYMENTS.get(method)!, `${ref}-paiement`);
        return Response.json({ invoice: view(invoice) });
      }

      case 'pay': {
        const invoice = await readInvoice(body.invoice_id);
        if (!invoice) return bad('Attestation introuvable', 404);
        const ref = asId(body.ref);
        if (!ref || !RECEIVED.includes(body.method)) return bad('Choisissez comment le patient a payé');
        const [earlier] = await db.Payment.filter({ invoice_id: invoice.id, creation_ref: ref }, 'created_date', 1);
        if (!earlier && patientDueOf(invoice) !== body.amount) return bad('Le montant à payer a changé. Fermez, puis rouvrez cette fenêtre.', 409);
        return Response.json({ invoice: view(await pay(invoice, body.method, ref)) });
      }

      case 'send': {
        const ids = [...new Set((Array.isArray(body.invoice_ids) ? body.invoice_ids : []).map(asId))].filter(Boolean);
        if (!ids.length || ids.length > MAX_SENT) return bad('Choisissez les attestations à envoyer');
        const found: Row[] = await db.Invoice.filter({ id: { $in: ids }, cabinet_id: practice, status: 'PENDING' }, '-invoice_date', MAX_SENT);
        const waiting = found.filter((invoice) => doctorOf(invoice) && ELECTRONIC.includes(invoice.type));
        // Un envoi par médecin et par mutuelle : chacun part avec le certificat de son médecin.
        const groups = new Map<string, Row[]>();
        for (const invoice of waiting) {
          const key = `${doctorIdOf(invoice)}|${invoice.oa_name?.trim() || ''}`;
          groups.set(key, [...(groups.get(key) || []), invoice]);
        }
        const sentAt = new Date().toISOString();
        let sent = 0;
        for (const group of groups.values()) {
          const [first] = group;
          const sum = (field: string) => group.reduce((total, invoice) => total + (invoice[field] || 0), 0);
          const batch = await db.InvoiceBatch.create({
            cabinet_id: practice, medecin_id: doctorIdOf(first), encode_par: nameOf(user), status: 'SENDING', trigger: 'manual', sent_at: sentAt,
            batch_number: `LOT-${sentAt.replace(/\D/g, '').slice(0, 14)}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`,
            oa_code: first.oa_code || first.oa_name || 'INCONNU', oa_name: first.oa_name || 'Mutuelle inconnue', invoice_count: group.length,
            total_amount: sum('total_amount'), insurance_total: sum('insurance_contribution'), patient_total: sum('patient_contribution'),
            invoice_ids: group.map(({ id }) => id),
          });
          for (const invoice of group) await db.Invoice.update(invoice.id, { status: 'SENT', batch_id: batch.id, sent_at: sentAt });
          await db.InvoiceBatch.update(batch.id, { status: 'SENT' });
          await journal('SERVER_INVOICES_SENT_BY_SECRETARIAT', 'InvoiceBatch', batch.id, { medecin: doctorOf(first)?.email, nombre: group.length });
          sent += group.length;
        }
        return Response.json({ sent, batches: groups.size });
      }

      case 'cancel': {
        const invoice = await readInvoice(body.invoice_id);
        if (!invoice || invoice.encode_par_id !== user.id) return bad('Vous ne pouvez annuler que vos propres attestations. Demandez au médecin.', 404);
        if (invoice.invoice_date !== brusselsDate() || invoice.sent_at) return bad("Cette attestation est déjà envoyée ou date d'un autre jour : demandez au médecin de l'annuler.", 409);
        const payments: Row[] = await db.Payment.filter({ invoice_id: invoice.id }, 'created_date', 50);
        if (payments.some((payment) => !payment.encode_par)) return bad('Le médecin a déjà noté un paiement sur cette attestation : demandez-lui de l\'annuler.', 409);
        // Relancé après une coupure, il termine de retirer les paiements.
        await db.Invoice.update(invoice.id, { status: 'CANCELLED', amount_paid: 0, amount_due: 0, paid_at: null });
        for (const payment of payments) await db.Payment.delete(payment.id);
        await journal('SERVER_INVOICE_CANCELLED_BY_SECRETARIAT', 'Invoice', invoice.id, { medecin: doctorOf(invoice)?.email, paiements_retires: payments.length });
        return Response.json({ invoice: view({ ...invoice, status: 'CANCELLED', amount_paid: 0, amount_due: 0 }) });
      }

      default:
        return bad('Action non reconnue');
    }
  } catch (error) {
    return serverError('secretariat', error);
  }
}
