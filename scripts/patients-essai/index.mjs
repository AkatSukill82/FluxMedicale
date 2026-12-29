/**
 * 50 patients inventés, de 2005 à aujourd'hui, à reprendre dans l'app : Patients, « ⋯ », « Reprendre d'un autre logiciel ».
 *
 *   npm run patients-essai                     écrit patients-essai.zip ici
 *   npm run patients-essai -- C:/dossier       l'écrit dans ce dossier
 *
 * Chaque nom finit par « (test) » : ces patients se retrouvent tous en cherchant ce mot.
 */
import fs from 'node:fs';
import path from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { toKmehr } from '../../src/components/dossier/smf.js';
import { testRecords } from './dossiers.mjs';

const doctor = { id: 'essai', email: 'essai@example.com', full_name: 'Médecin Essai', cabinet_id: 'essai' };
const records = testRecords({ doctors: [doctor] });
const entries = Object.fromEntries(records.map(({ patient, tables, medications, files }) => {
  const [name] = patient.name;
  const marked = { ...patient, name: [{ ...name, family: `${name.family} (test)` }] };
  const attached = new Map([...files].map(([id, bytes]) => [id, { mime: 'application/pdf', base64: bytes.toString('base64') }]));
  return [`${patient.id}.xml`, strToU8(toKmehr({ patient: marked, records: { ...tables, FollowUpTask: [] }, medications, files: attached, doctor }))];
}));
const target = path.resolve(process.argv[2] || '.', 'patients-essai.zip');
fs.writeFileSync(target, zipSync(entries, { level: 6 }));
const count = (name) => records.reduce((sum, { tables }) => sum + tables[name].length, 0);
console.log(`${records.length} patients, ${count('Consultation')} consultations, ${count('LabResult')} prises de sang, ${count('PatientDocument')} lettres\n${target}`);
