/**
 * Lecture du titulaire (« subject ») d'un certificat X.509 encodé en base64 DER.
 *
 * L'émetteur d'un certificat belge (« Citizen CA ») porte lui aussi un
 * serialNumber, et il vient avant le titulaire : chercher le premier
 * serialNumber du fichier renvoie le numéro de l'autorité, pas le NISS.
 * On parcourt donc la structure jusqu'au champ subject.
 */
const OIDS = {
  '550403': 'commonName',
  '550404': 'surname',
  '550405': 'serialNumber',
  '55042a': 'givenName',
};

const SEQUENCE = 0x30;
const SET = 0x31;
const OID = 0x06;
const BMP_STRING = 0x1e;
const VERSION = 0xa0;

function readNode(bytes, offset) {
  if (offset + 2 > bytes.length) throw new Error('Certificat tronqué');
  const tag = bytes[offset];
  let length = bytes[offset + 1];
  let start = offset + 2;
  if (length & 0x80) {
    const count = length & 0x7f;
    if (count === 0 || count > 4) throw new Error('Longueur DER non prise en charge');
    length = 0;
    for (let i = 0; i < count; i++) length = length * 256 + bytes[start + i];
    start += count;
  }
  const end = start + length;
  if (!(end <= bytes.length)) throw new Error('Certificat tronqué');
  return { tag, start, end };
}

function children(bytes, node) {
  const nodes = [];
  for (let offset = node.start; offset < node.end;) {
    const child = readNode(bytes, offset);
    nodes.push(child);
    offset = child.end;
  }
  return nodes;
}

function readText(bytes, node) {
  const content = bytes.subarray(node.start, node.end);
  const encoding = node.tag === BMP_STRING ? 'utf-16be' : 'utf-8';
  return new TextDecoder(encoding).decode(content).trim();
}

/** @returns {{surname?: string, givenName?: string, serialNumber?: string, commonName?: string}} */
export function readCertificateSubject(base64) {
  const bytes = Uint8Array.from(atob(base64.replace(/\s/g, '')), (c) => c.charCodeAt(0));
  const [tbsCertificate] = children(bytes, readNode(bytes, 0));
  const fields = children(bytes, tbsCertificate);
  // [version], numéro de série, algorithme, émetteur, validité, titulaire
  const subject = fields[fields[0].tag === VERSION ? 5 : 4];
  if (subject?.tag !== SEQUENCE) throw new Error('Titulaire du certificat introuvable');

  const result = {};
  for (const set of children(bytes, subject)) {
    if (set.tag !== SET) continue;
    for (const attribute of children(bytes, set)) {
      const [type, value] = children(bytes, attribute);
      if (type?.tag !== OID || !value) continue;
      const hex = Array.from(bytes.subarray(type.start, type.end), (b) => b.toString(16).padStart(2, '0')).join('');
      const name = OIDS[hex];
      if (name && !result[name]) result[name] = readText(bytes, value);
    }
  }
  return result;
}
