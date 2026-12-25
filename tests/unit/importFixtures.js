/** Aides communes aux essais de reprise : fichiers d'essai, messages KMEHR et archives fabriqués. */
import { readFileSync } from 'node:fs';
import { crc32, deflateRawSync } from 'node:zlib';

const folder = new URL('../fixtures/import/', import.meta.url);

/**
 * Fichiers d'essai.
 *  - officiel-*.xml : exemples publiés par la plateforme eHealth (standard KMEHR, licence CC0), téléchargés le
 *    24/12/2026 depuis https://www.ehealth.fgov.be/standards/kmehr (migration-formats, sumehr, clinical-summary, contact-report)
 *  - fictif-smf.xml : écrit pour ces essais, validé contre le XSD KMEHR 1.43
 *  - fictif-fhir.json : écrit pour ces essais, avec les adresses des profils belges
 */
export const fixture = (name) => new File([readFileSync(new URL(name, folder))], name);
export const fixtureText = (name, encoding = 'utf8') => readFileSync(new URL(name, folder)).toString(encoding);

export const TODAY = '2024-06-01';

export const file = (content, name = 'export.xml') => new File([content], name);

const cd = (scheme, code) => `<cd S="${scheme}" SV="1.0">${code}</cd>`;

/** Élément KMEHR : `inside` est ajouté tel quel. */
export const item = (type, inside = '', id = '') => `<item><id S="ID-KMEHR" SV="1.0">1</id>${id && `<id S="LOCAL" SL="MF-ID" SV="1.0">${id}</id>`}${cd('CD-ITEM', type)}${inside}</item>`;
export const text = (value) => `<content><text L="fr">${value}</text></content>`;
export const life = (code) => `<lifecycle>${cd('CD-LIFECYCLE', code)}</lifecycle>`;

export const transaction = (type, inside = '', { date = '2024-03-01', id = '' } = {}) => `<transaction><id S="ID-KMEHR" SV="1.0">1</id>${id && `<id S="LOCAL" SL="MF-ID" SV="1.0">${id}</id>`}${cd('CD-TRANSACTION', type)}<date>${date}</date><time>10:00:00</time><author><hcparty>${cd('CD-HCPARTY', 'persphysician')}<familyname>Fictief</familyname></hcparty></author><iscomplete>true</iscomplete><isvalidated>true</isvalidated>${inside}</transaction>`;

export const patientFolder = ({ niss = '', family = 'Essai', given = 'Ann', birth = '<date>1901-02-03</date>', local = '', more = '' } = {}, transactions = transaction('clinicalsummary')) => `<folder><id S="ID-KMEHR" SV="1.0">1</id><patient>${niss && `<id S="ID-PATIENT" SV="1.0">${niss}</id>`}${local && `<id S="LOCAL" SL="x" SV="1.0">${local}</id>`}<firstname>${given}</firstname><familyname>${family}</familyname><birthdate>${birth}</birthdate><sex>${cd('CD-SEX', 'female')}</sex>${more}</patient>${transactions}</folder>`;

export const message = (folders, { kind = 'gpsoftwaremigration', declaration = '<?xml version="1.0" encoding="UTF-8"?>' } = {}) => `${declaration}<kmehrmessage xmlns="http://www.ehealth.fgov.be/standards/kmehr/schema/v1"><header><standard>${cd('CD-STANDARD', '20160601')}<specialisation>${cd('CD-MESSAGE', kind)}</specialisation></standard><id S="ID-KMEHR" SV="1.0">1.1</id><date>2024-03-02</date><time>09:00:00</time></header>${folders}</kmehrmessage>`;

/** NISS fictif valide, pour un jour et un numéro d'ordre donnés. */
export const nissOf = (day, order) => {
  const body = `${day}${String(order).padStart(3, '0')}`;
  return `${body}${String(97 - (Number(body) % 97)).padStart(2, '0')}`;
};

/** Archive ZIP. `change` permet de fausser une entrée pour les essais de sécurité. */
export function zip(entries, change = {}) {
  const parts = [];
  const table = [];
  let offset = 0;
  entries.forEach(([name, content]) => {
    const raw = Buffer.from(content);
    const packed = deflateRawSync(raw);
    const nameBytes = Buffer.from(name);
    const fields = { flags: 0x800, method: 8, crc: crc32(raw), packed: packed.length, size: raw.length, offset, ...change };
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(fields.flags, 6);
    local.writeUInt16LE(fields.method, 8);
    local.writeUInt32LE(fields.crc, 14);
    local.writeUInt32LE(fields.packed, 18);
    local.writeUInt32LE(fields.size, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(fields.flags, 8);
    central.writeUInt16LE(fields.method, 10);
    central.writeUInt32LE(fields.crc, 16);
    central.writeUInt32LE(fields.packed, 20);
    central.writeUInt32LE(fields.size, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(fields.offset, 42);
    parts.push(local, nameBytes, packed);
    table.push(central, nameBytes);
    offset += local.length + nameBytes.length + packed.length;
  });
  const directory = Buffer.concat(table);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}
