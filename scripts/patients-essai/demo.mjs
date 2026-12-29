import { testRecords } from './dossiers.mjs';

const pad = (n) => String(n).padStart(2, '0');
const iso = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Les 50 patients pour `npm run demo`, avec ce qu'un fichier d'un autre logiciel ne contient pas : agenda, factures et grossesse. */
export function demoPatients(doctors, today = new Date()) {
  const records = testRecords({ doctors, today });
  const tables = { Patient: records.map(({ patient }) => patient), RendezVous: [], Invoice: [], Pregnancy: [] };
  records.forEach((record) => Object.entries(record.tables).forEach(([name, list]) => { tables[name] = [...(tables[name] || []), ...list]; }));
  const files = Object.fromEntries(records.flatMap((record) => [...record.files].map(([id, bytes]) => [`prive/${id}`, bytes])));
  const by = (doctor, date, fields) => ({ created_by: doctor.email, created_by_id: doctor.id, created_date: date.toISOString(), updated_date: date.toISOString(), cabinet_id: doctor.cabinet_id, ...fields });
  const at = (days) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + days, 12);

  let turn = 0;
  const reasons = ['Contrôle', 'Renouvellement du traitement', 'Résultats de labo', 'Tension', 'Fatigue', 'Douleur au dos', 'Vaccin', 'Certificat'];
  for (let days = -7; days <= 21; days += 1) {
    const date = at(days);
    if (date.getDay() % 6) doctors.forEach((doctor, d) => ['08:30', '09:30', '11:00', '11:30', '14:00', '15:00', '16:30'].slice(0, days > 7 ? 3 : 7).forEach((heure_debut, i) => {
      const [hour, minute] = heure_debut.split(':').map(Number);
      const end = hour * 60 + minute + 20;
      const { patient } = records[(turn * 7) % records.length];
      tables.RendezVous.push(by(doctor, at(-20), {
        id: `essai-rdv-${turn}`, patient_id: patient.id, date: iso(date), heure_debut, heure_fin: `${pad(Math.floor(end / 60))}:${pad(end % 60)}`, type_consultation: i === 6 ? 'Vaccination' : i % 3 ? 'Consultation' : 'Contrôle',
        motif: i === 6 ? 'Vaccin' : reasons[(turn + d) % reasons.length], statut: days < 0 ? 'Terminé' : i % 2 ? 'Planifié' : 'Confirmé', medecin_assigne: doctor.email,
      }));
      turn += 1;
    }));
  }

  const price = 2350; // code 101032, en cents
  tables.Consultation.filter(({ date_consultation: date }) => new Date(date) > at(-75)).forEach((visit, i) => {
    const doctor = doctors.find(({ email }) => email === visit.medecin_email);
    const { patient } = records.find((record) => record.patient.id === visit.patient_id);
    const status = ['PAID', 'NOT_SENT', 'PAID', 'PARTIAL'][i % 4];
    const invoice = by(doctor, new Date(visit.date_consultation), {
      id: `essai-facture-${i}`, invoice_number: `F-ESSAI-${pad(i + 1)}`, patient_id: patient.id, patient_name: `${patient.name[0].given[0]} ${patient.name[0].family}`, provider_id: doctor.email, invoice_date: visit.date_consultation.slice(0, 10),
      type: 'EATTEST', payment_method: ['CARD', 'CASH', 'PAYCONIQ'][i % 3], status, total_amount: price, amount_paid: { PAID: price, PARTIAL: 1000 }[status] || 0,
      invoice_lines: [{ nomenclature_code: '101032', description: 'Consultation au cabinet', quantity: 1, unit_price: price, amount: price, consultation_id: visit.id }],
    });
    tables.Invoice.push(invoice);
    visit.facture_id = invoice.id;
  });

  const mother = records.find(({ patient }) => patient.name[0].family === 'Roland');
  const start = at(-24 * 7 - 3);
  tables.Pregnancy.push(by(doctors.find(({ email }) => email === mother.patient.created_by), at(-100), {
    id: 'essai-grossesse', patient_id: mother.patient.id, statut: 'EN_COURS', dernieres_regles: iso(start), terme: iso(at(280 - 24 * 7 - 3)), terme_source: 'regles', gestite: 2, parite: 1,
  }));
  return { tables, files };
}
