import { jsPDF } from 'jspdf';
import { ACUTE, ANALYSES, BASIC, CONDITIONS } from './maladies.mjs';
import { ALLERGIES, FAMILY, GROWTH, LABS, PEOPLE, PLACES, STREETS, SURGERIES } from './personnes.mjs';

/**
 * Écrit les dossiers des 50 patients inventés, de 2005 (ou de leur naissance) à aujourd'hui.
 * Toujours les mêmes pour un même jour : le hasard part d'un nombre fixe.
 */
export const FIRST_YEAR = 2005;

const pad = (n) => String(n).padStart(2, '0');
const iso = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const shown = (value) => iso(new Date(value)).split('-').reverse().join('/');
const plus = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, date.getHours(), date.getMinutes());
const comma = (value, digits) => value.toFixed(digits).replace('.', ',');

function random(seed) {
  let state = seed;
  const next = () => { state = (state + 0x6D2B79F5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const between = (low, high) => low + Math.floor(next() * (high - low + 1));
  return { next, between, chance: (p) => next() < p, pick: (list) => list[Math.floor(next() * list.length)], spread: () => (next() + next() + next()) * 2 / 3 - 1 };
}

/** Une heure de consultation, un jour ouvrable. */
function visitTime(dice, year, month) {
  const date = new Date(year, month - 1, dice.between(1, 28), dice.between(8, 17), dice.pick([0, 15, 30, 45]));
  return { 0: plus(date, 1), 6: plus(date, 2) }[date.getDay()] || date;
}

const egfr = (creat, age, isMan) => {
  const [k, a] = isMan ? [0.9, -0.302] : [0.7, -0.241];
  return 142 * Math.min(creat / k, 1) ** a * Math.max(creat / k, 1) ** -1.2 * 0.9938 ** age * (isMan ? 1 : 1.012);
};

function bloodTest({ dice, person, own, date, age, active, extra }) {
  const isMan = person.sex === 'm';
  const v = { isMan, wave: Math.sin(date.getFullYear() * 1.7 + own.phase), noise: dice.spread() };
  ANALYSES.forEach(([key, , , , , , , means, spread]) => { v[key] = means[isMan ? 0 : 1] + (own.offsets[key] + dice.spread() * 0.6) * spread; });
  v.ldl += Math.min(Math.max(age - 30, 0), 35) * 0.35;
  active.forEach(({ key, since }) => CONDITIONS[key].labs?.(Math.max(date.getFullYear() + date.getMonth() / 12 - since, 0), v));
  Object.assign(v, extra?.values);
  Object.assign(v, { ht: v.hb * 3, rbc: v.hb * 10 / v.mcv * 2.95, neutro: v.wbc * 0.58, lympho: v.wbc * 0.31, chol: v.ldl + v.hdl + v.tg / 5, egfr: egfr(v.creat, age, isMan) });
  const wanted = new Set([...BASIC, ...active.flatMap(({ key }) => CONDITIONS[key].panel || []), ...(age > 45 || active.some(({ key }) => key === 'diab') ? ['hba1c'] : []), ...(isMan && age > 55 ? ['psa'] : []), ...(own.vitamins(date.getFullYear()) ? ['ferritin', 'vitd', 'vitb12', 'folate'] : [])]);
  return ANALYSES.filter(([key]) => wanted.has(key)).map(([key, name, code, unit, digits, men, women, , , category]) => {
    const value = Number(Math.max(v[key], 0.1).toFixed(digits));
    const [low, high] = isMan ? men : women;
    const flag = low !== null && value < low ? 'low' : high !== null && value > high ? 'high' : 'normal';
    return {
      code, name, value: comma(value, digits), numeric_value: value, unit, category, flag,
      ...(low !== null && { reference_low: low }), ...(high !== null && { reference_high: high }),
      reference_range: low !== null && high !== null ? `${low} - ${high}`.replaceAll('.', ',') : `${low !== null ? '>' : '<'} ${low ?? high}`.replace('.', ','),
    };
  });
}

/** Ce que le médecin écrit en lisant les résultats : les valeurs hors norme, et celles de la fois d'avant. */
function comment(results, before) {
  const abnormal = results.filter(({ flag }) => flag !== 'normal');
  if (!abnormal.length) return 'Tous les résultats sont dans les normes du laboratoire.';
  return abnormal.slice(0, 7).map(({ name, value, unit }) => {
    const last = before?.results.find((one) => one.name === name);
    return `${name} ${value} ${unit}${last ? ` (${last.value} le ${shown(before.sample_date)})` : ''}.`;
  }).join('\n');
}

function letterPdf({ name, birth, date, from, title, body }) {
  const doc = new jsPDF({ compress: true });
  doc.setFont('helvetica', 'bold').setFontSize(11).text(`${from} (essai)`, 20, 22);
  doc.setFont('helvetica', 'normal').setFontSize(10).text('Document inventé pour essayer FluxMed', 20, 28).text(shown(date), 190, 22, { align: 'right' });
  doc.setFontSize(15).setFont('helvetica', 'bold').text(title, 20, 48);
  doc.setFont('helvetica', 'normal').setFontSize(11).text(`Concerne : ${name}, ${shown(birth)}`, 20, 58);
  doc.text(doc.splitTextToSize(`Cher confrère, chère consœur,\n\nMerci de m'avoir adressé ce patient.\n\n${body}\n\nBien à vous,`, 170), 20, 72);
  doc.setCreationDate(date).setFileId('0'.repeat(32));
  return Buffer.from(doc.output('arraybuffer'));
}

const CHILD_VACCINES = [
  [2, 'Infanrix Hexa', 'AUTRE', 1], [2, 'Prevenar 13', 'PNEUMOCOQUE', 1], [3, 'Infanrix Hexa', 'AUTRE', 2], [4, 'Infanrix Hexa', 'AUTRE', 3], [4, 'Prevenar 13', 'PNEUMOCOQUE', 2], [12, 'M-M-RVaxPro', 'AUTRE', 1], [12, 'Prevenar 13', 'PNEUMOCOQUE', 3],
  [15, 'Infanrix Hexa', 'AUTRE', 4], [66, 'Tetravac', 'TETANOS', 5], [120, 'M-M-RVaxPro', 'AUTRE', 2], [156, 'Gardasil 9', 'HPV', 1], [162, 'Gardasil 9', 'HPV', 2], [180, 'Boostrix', 'TETANOS', 6],
];

function vaccinations({ dice, person, birth, today }) {
  const list = [];
  const add = (date, vaccine_name, vaccine_type, more) => { if (date <= today && date.getFullYear() >= FIRST_YEAR) list.push({ vaccine_name, vaccine_type, vaccination_date: iso(date), lot_number: `ESSAI${dice.between(1000, 9999)}`, site: dice.pick(['Bras gauche', 'Bras droit']), ...more }); };
  if (person.born >= 2000) CHILD_VACCINES.forEach(([months, name, type, dose_number]) => add(new Date(birth.getFullYear(), birth.getMonth() + months, birth.getDate() + 4), name, type, { dose_number }));
  const isFragile = (year) => year - person.born >= 65 || ['diab', 'bpco', 'asthme', 'ic', 'coronaire', 'irc', 'pr'].some((key) => person.conditions[key] <= year);
  const thisYear = today.getFullYear();
  for (let year = FIRST_YEAR; year <= thisYear; year += 1) {
    if (isFragile(year) && dice.chance(0.88)) add(new Date(year, 9, dice.between(5, 28)), year < 2018 ? 'Influvac' : 'Vaxigrip Tetra', 'GRIPPE');
    if (year - person.born >= 18 && (year - FIRST_YEAR - person.born % 10) % 10 === 0) add(new Date(year, dice.between(1, 10), dice.between(1, 28)), 'Boostrix', 'TETANOS', { next_dose_date: `${year + 10}-01-15` });
    if (year === Math.max(2012, person.born + 66)) add(new Date(year, 10, dice.between(1, 28)), year < 2023 ? 'Prevenar 13' : 'Prevenar 20', 'PNEUMOCOQUE', { dose_number: 1 });
    if (person.born <= 2008 && (year === 2021 || (year > 2021 && isFragile(year)))) {
      if (year === 2021) { const first = new Date(2021, person.born < 1960 ? 2 : 5, dice.between(1, 28)); add(first, 'Comirnaty', 'COVID', { dose_number: 1 }); add(plus(first, 35), 'Comirnaty', 'COVID', { dose_number: 2 }); } else add(new Date(year, 9, dice.between(5, 28)), 'Comirnaty', 'COVID', { dose_number: year - 2019 });
    }
  }
  return list;
}

function dossier(person, index, { doctors, today }) {
  const dice = random(7919 * (index + 1));
  const birth = new Date(person.born, dice.between(0, 11), dice.between(1, 28));
  const isMan = person.sex === 'm';
  const own = { phase: dice.next() * 6, offsets: Object.fromEntries(ANALYSES.map(([key]) => [key, dice.spread() * 0.8])), vitamins: (year) => (year + index) % 3 === 0 };
  const id = `essai-${pad(index + 1)}`;
  const allergies = dice.chance(0.6) ? [ALLERGIES[index % ALLERGIES.length], ...(dice.chance(0.25) ? [ALLERGIES[(index + 4) % ALLERGIES.length]] : [])] : [];
  const noPenicillin = allergies.some(([allergen]) => allergen === 'Pénicilline');
  const name = `${person.given} ${person.family}`;
  const doctor = doctors[index % doctors.length];
  const height = GROWTH[person.sex].height[18] + dice.between(-9, 9);
  const heavy = Object.keys(person.conditions).reduce((sum, key) => sum + (CONDITIONS[key].bmi || 0), 0);
  const bmi = 22.6 + dice.next() * 3.6 + heavy * 0.8;
  const known = Object.entries(person.conditions).map(([key, since]) => ({ key, since })).sort((a, b) => a.since - b.since);
  const tables = { MedicalHistory: [], Allergy: [], Vaccination: [], Consultation: [], VitalSigns: [], LabResult: [], PatientDocument: [], Prescription: [], FollowUpTask: [] };
  const files = new Map();
  const add = (table, date, fields, author = doctor) => {
    const record = { id: `${id}-${table.toLowerCase()}-${tables[table].length + 1}`, patient_id: id, created_by: author.email, created_by_id: author.id, created_date: date.toISOString(), updated_date: date.toISOString(), cabinet_id: author.cabinet_id, ...fields };
    tables[table].push(record);
    return record;
  };
  const ageOn = (date) => (date - birth) / 31557600000;
  const activeOn = (date) => known.filter(({ since }) => since < date.getFullYear() || (since === date.getFullYear() && date.getMonth() >= 3));

  let previousLab;
  function visit(date, [motif, anamnese, examen_clinique, prescriptions], diagnostic, { temperature, more = [] } = {}) {
    const age = ageOn(date);
    const active = activeOn(date);
    // Un confrère remplace de temps en temps.
    const author = dice.chance(0.12) ? doctors[(index + 1) % doctors.length] : doctor;
    const record = add('Consultation', date, { medecin_email: author.email, date_consultation: date.toISOString(), motif, anamnese, examen_clinique: [examen_clinique, ...more].filter(Boolean).join('\n'), diagnostic, prescriptions, statut: 'Completee' }, author);
    const isChild = age < 18;
    const step = Math.floor(Math.min(age, 17.99));
    const grown = (list) => list[step] + (list[step + 1] - list[step]) * (Math.min(age, 17.99) - step);
    const tall = isChild ? Math.round(grown(GROWTH[person.sex].height)) : height;
    const time = date.getFullYear() + date.getMonth() / 12;
    const drift = Math.sin(time * 0.35 + own.phase) * 0.8 + Math.sin(time * 1.3 + own.phase * 2) * 0.25 + dice.spread() * 0.15;
    const weight = isChild ? grown(GROWTH[person.sex].weight) * (1 + own.offsets.hb * 0.1) : (bmi + Math.min(age - 18, 45) * 0.05 + drift) * (height / 100) ** 2;
    const push = active.reduce((sum, { key }) => sum + (CONDITIONS[key].bp || 0), 0);
    const systolic = Math.round((isChild ? 92 + age : 112 + Math.max(age - 30, 0) * 0.26 + push) + dice.spread() * 11);
    const kilos = Number(weight.toFixed(1));
    add('VitalSigns', date, {
      consultation_id: record.id, measured_at: date.toISOString(), measured_by: author.email, weight: kilos, height: tall, bmi: Number((kilos / (tall / 100) ** 2).toFixed(1)),
      ...(age >= 3 && { systolic_bp: systolic, diastolic_bp: Math.round(systolic * 0.6 + dice.spread() * 5) }),
      heart_rate: Math.round((age < 2 ? 125 : age < 10 ? 95 : 71) + dice.spread() * 9 + (temperature > 38 ? 16 : 0)),
      ...(temperature && { temperature: Number((temperature + dice.spread() * 0.3).toFixed(1)) }),
      ...((temperature > 37.4 || active.some(({ key }) => CONDITIONS[key].spo2)) && { oxygen_saturation: Math.min(99, 98 + active.reduce((sum, { key }) => sum + (CONDITIONS[key].spo2 || 0), 0) + dice.between(-1, 1)) }),
    }, author);
    return record;
  }

  function lab(date, extra) {
    const sample = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 8, dice.pick([0, 10, 20, 30, 40]));
    const results = bloodTest({ dice, person, own, date: sample, age: ageOn(sample), active: activeOn(sample), extra });
    const result = new Date(plus(sample, 1).setHours(16, 30));
    const report = add('LabResult', result, {
      laboratory_name: LABS[index % LABS.length], order_number: `E${String(sample.getFullYear()).slice(2)}-${pad(index + 1)}${pad(sample.getMonth() + 1)}${pad(sample.getDate())}`,
      sample_date: sample.toISOString(), result_date: result.toISOString(), source: 'manual', status: 'validated', prescriber_email: doctor.email, results,
      has_abnormal: results.some(({ flag }) => flag !== 'normal'), has_critical: false,
    });
    return report;
  }

  /** Une visite avec prise de sang, puis une visite pour lire les résultats. */
  function bloodCycle(date, visitText, diagnostic) {
    visit(date, [visitText[0], visitText[1], visitText[2], `${visitText[3]}\nPrise de sang demandée.`], diagnostic);
    const report = lab(plus(date, dice.between(0, 2)));
    const back = plus(date, 7 * dice.between(1, 2));
    if (back > today) return;
    Object.assign(report, { read_at: back.toISOString(), read_by: doctor.email });
    const found = comment(report.results, previousLab);
    visit(back, ['Résultats de la prise de sang', `Vient chercher les résultats du ${shown(report.sample_date)}. Pas de nouvelle plainte.`, '', report.has_abnormal ? 'Résultats expliqués. Contrôle à la prochaine prise de sang.' : 'Résultats expliqués. Pas de changement.'], report.has_abnormal ? 'Prise de sang : valeurs hors norme' : 'Prise de sang normale', { more: [found] });
    previousLab = report;
  }

  const thisYear = today.getFullYear();
  for (let year = Math.max(FIRST_YEAR, person.born); year <= thisYear; year += 1) {
    const age = year - person.born;
    known.filter(({ since }) => since === year).forEach(({ key }) => {
      const { title, visits, letter } = CONDITIONS[key];
      const date = visitTime(dice, year, 4);
      if (date > today) return;
      bloodCycle(date, visits[0], `${title}, nouveau diagnostic`);
      if (letter) document(letter, plus(date, 45));
    });
    const active = known.filter(({ since }) => since < year);
    const plan = [];
    if (active.length) {
      plan.push([3, true], [9, active.some(({ key }) => CONDITIONS[key].twice)]);
      if (active.length > 2) plan.push([6, false]);
    } else if (age >= 18 && (age >= 45 || (year + index) % 2 === 0)) plan.push([4, true]);
    plan.forEach(([month, withBlood], i) => {
      const date = visitTime(dice, year, month + dice.between(0, 1));
      if (date > today) return;
      const one = active.length ? active[(year + i) % active.length] : null;
      const text = one ? dice.pick(CONDITIONS[one.key].visits) : ['Bilan de santé', 'Se sent en forme. Dort bien. Pas de médicament.', 'Cœur, poumons et ventre normaux. Peau sans particularité.', 'Conseils : bouger, manger varié. Revoir dans un ou deux ans.'];
      const state = one ? `${CONDITIONS[one.key].title}, ${dice.pick(['état stable', 'à surveiller', 'état stable', 'sans changement'])}` : 'Bilan de santé sans particularité';
      if (withBlood) bloodCycle(date, text, state); else visit(date, text, state);
    });
    if (age >= 1 && age < 18) {
      const date = visitTime(dice, year, 9);
      if (date <= today && date > birth) visit(date, ['Contrôle de la croissance', 'Mange de tout. Dort bien. À l\'aise à l\'école.', 'Développement normal pour l\'âge. Cœur et poumons normaux. Colonne droite.', 'Vaccins vérifiés. Revoir dans un an.'], 'Croissance normale');
    }
    if (age === 10 || age === 15) { const date = visitTime(dice, year, 5); if (date <= today) bloodCycle(date, ['Fatigue', 'Se plaint de fatigue depuis un mois. Appétit conservé.', 'Examen normal. Pas de ganglion.', 'Sommeil plus régulier.'], 'Fatigue'); }
    // Une maladie de passage, deux certaines années
    const count = age < 8 ? dice.between(2, 3) : dice.between(0, 2);
    for (let n = 0; n < count; n += 1) {
      const date = visitTime(dice, year, dice.between(1, 12));
      const now = ageOn(date);
      const choices = ACUTE.filter(([from, to, , , , , , , sex]) => now >= from && now <= to && (!sex || sex === person.sex));
      if (date <= today && now > 0.1) {
        const [, , motif, anamnese, examen, diagnostic, traitement, temperature] = dice.pick(choices);
        visit(date, [motif, anamnese, examen, noPenicillin ? traitement.replace('Amoxicilline 1 g, 3 par jour', 'Moxifloxacine 400 mg, 1 par jour') : traitement], diagnostic, { temperature });
        if (motif === 'Pneumonie') {
          const report = lab(date, { values: { crp: 118 + dice.between(0, 60), wbc: 15.2 } });
          Object.assign(report, { read_at: report.result_date, read_by: doctor.email });
        }
      }
    }
    active.forEach(({ key, since }) => { const { letter } = CONDITIONS[key]; if (letter && (year - since) % 4 === 0) { const date = visitTime(dice, year, 11); if (date <= today) document(letter, date); } });
  }

  function document([from, title, type, body], date) {
    if (date > today) return;
    const record = add('PatientDocument', date, {
      title, document_type: type, document_date: iso(date), file_name: `${iso(date)}-${type}.pdf`, file_type: 'application/pdf', description: `${from}. ${body}`, medecin_email: doctor.email, source: 'upload', is_confidential: false,
    });
    record.file_uri = `prive/${record.id}`;
    files.set(record.id, letterPdf({ name, birth, date, from, title, body }));
  }

  // Le résumé du dossier
  const opened = new Date(Math.max(FIRST_YEAR, person.born), 0, 10, 9);
  known.forEach(({ key, since }) => add('MedicalHistory', opened, { type: 'maladie_chronique', title: CONDITIONS[key].title, icd10_code: CONDITIONS[key].icd, date_onset: `${since}-04-15`, is_active: true }));
  const ageNow = ageOn(today);
  SURGERIES.filter(([, from, , sex]) => ageNow > from + 1 && (!sex || sex === person.sex)).filter(() => dice.chance(0.28)).slice(0, 3).forEach(([title, from, to]) => {
    const year = person.born + dice.between(from, Math.min(to, Math.floor(ageNow) - 1));
    add('MedicalHistory', opened, { type: 'chirurgie', title, date_onset: `${year}-${pad(dice.between(1, 12))}-${pad(dice.between(1, 28))}`, is_active: false, hospital: 'Hôpital d\'essai' });
  });
  const relatives = dice.between(0, FAMILY.length - 1);
  [FAMILY[relatives], FAMILY[(relatives + 3) % FAMILY.length]].forEach(([title, family_member]) => add('MedicalHistory', opened, { type: 'antecedent_familial', title, family_member, is_active: true }));
  allergies.forEach(([allergen, allergen_type, severity, reaction]) => add('Allergy', opened, { allergen, allergen_type, severity, reaction, status: 'ACTIVE', onset_date: `${Math.max(person.born + 2, 1990)}-06-01`, dossier_medecin: doctor.email }));
  vaccinations({ dice, person, birth, today }).forEach((vaccine) => add('Vaccination', new Date(`${vaccine.vaccination_date}T10:00:00`), { ...vaccine, administered_by: doctor.full_name }));

  const medications = [];
  known.forEach(({ key, since }) => (CONDITIONS[key].meds || []).forEach(([title, frequency, after]) => {
    // Deux maladies peuvent demander le même médicament : une seule ligne
    const molecule = title.split(' ')[0];
    const twin = medications.findIndex((one) => one.name.split(' ')[0] === molecule);
    if (since + after > thisYear || (twin >= 0 && key !== 'coronaire')) return;
    if (twin >= 0) medications.splice(twin, 1);
    medications.push({ id: `${id}-med-${medications.length + 1}-${key}`, name: title, dosage: '', frequency, startDate: `${since + after}-04-20`, endDate: '', notes: CONDITIONS[key].title, archived: false, isCustom: false, interactionCategory: '' });
  }));
  if (medications.length) {
    const date = new Date(Math.min(plus(today, -dice.between(6, 70)), today));
    add('Prescription', date, { medecin_email: doctor.email, date_prescription: date.toISOString(), tracking_status: 'ACTIVE', dossier_medecin: doctor.email, medicaments: medications.map((one) => ({ nom_produit: one.name, posologie: one.frequency, duree_traitement: '90 jours' })) });
  }
  if (known.length && index % 3 === 0) add('FollowUpTask', plus(today, -20), { task_type: 'CUSTOM', title: dice.pick(['Appeler pour les résultats', 'Prise de sang à refaire', 'Revoir la tension', 'Demander l\'avis du spécialiste']), due_date: iso(plus(today, dice.between(-4, 25))), status: 'PENDING', priority: 'NORMAL', assigned_to: doctor.email });

  const [postalCode, city] = PLACES[index % PLACES.length];
  const isDutch = person.language === 'nl';
  const patient = {
    id, created_by: doctor.email, created_by_id: doctor.id, created_date: opened.toISOString(), updated_date: opened.toISOString(), cabinet_id: doctor.cabinet_id,
    name: [{ use: 'official', family: person.family, given: [person.given] }], gender: isMan ? 'male' : 'female', birthDate: iso(birth), langue: person.language, statut: 'Actif', identifier: [],
    telecom: [{ system: 'phone', use: 'mobile', value: `0470 00 01 ${pad(index + 1)}` }, { system: 'email', use: 'home', value: `patient${pad(index + 1)}@example.com` }],
    address: [{ line: [`${STREETS[isDutch ? 'nl' : 'fr'][index % (isDutch ? 5 : 6)]} ${dice.between(1, 180)}`], postalCode, city, country: 'BE' }],
    mutuelle: dice.pick(['130', '319', '509', '306']), numero_mutuelle: `ESSAI${pad(index + 1)}`, groupe_sanguin: dice.pick(['O+', 'A+', 'B+', 'O-', 'A-', 'AB+']), attending_physician: doctor.full_name, allergies: '',
    medicaments_actuels: medications.length ? JSON.stringify(medications) : '',
    notes_importantes: dice.pick(['', 'Préfère un rendez-vous le matin.', 'Vient avec un proche.', 'Entend mal : parler face à la personne.', 'Travaille de nuit, appeler après 14 h.']),
    ...(ageNow > 74 && { care_wishes: 'Souhaite rester à la maison le plus longtemps possible.', trusted_person: { name: `Alex ${person.family}`, relation: 'enfant', phone: `0470 00 02 ${pad(index + 1)}` } }),
    gdpr_consent: { has_consented: true, data_processing_consent: true, consent_date: opened.toISOString() },
  };
  return { patient, tables, medications, files };
}

/** @param {{ doctors: { id: string, email: string, full_name: string, cabinet_id: string }[], today?: Date }} options */
export const testRecords = ({ doctors, today = new Date() }) => PEOPLE.map((person, index) => dossier(person, index, { doctors, today }));
