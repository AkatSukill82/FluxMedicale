/**
 * Lecture d'une carte eID belge par Web eID (extension + application), sans PIN.
 *
 * Le certificat de signature contient le NISS, le nom et les prénoms. L'adresse n'y
 * figure pas : elle s'importe depuis un fichier .eid. La photo n'est jamais lue.
 *
 * Protocole : https://github.com/web-eid/web-eid.js (MIT). Chaque demande reçoit
 * « -ack » de l'extension, puis « -success » ou « -failure » de l'application.
 */
import { readCertificateSubject } from './x509Subject';

const PROTOCOL_VERSION = '2.2.0';
const ACK_TIMEOUT = 1500;
const STATUS_TIMEOUT = 7000;
const READ_TIMEOUT = 125000;

const MESSAGES = {
  ERR_WEBEID_USER_CANCELLED: 'Lecture annulée.',
  ERR_WEBEID_USER_TIMEOUT: 'Délai dépassé : relancez la lecture et confirmez dans la fenêtre Web eID.',
  ERR_WEBEID_ACTION_TIMEOUT: 'Délai dépassé : relancez la lecture et confirmez dans la fenêtre Web eID.',
  ERR_WEBEID_ACTION_PENDING: 'Une lecture est déjà en cours : regardez la fenêtre Web eID.',
  ERR_WEBEID_EXTENSION_UNAVAILABLE: "L'extension Web eID n'est pas active dans ce navigateur.",
  ERR_WEBEID_NATIVE_UNAVAILABLE: "L'application Web eID n'est pas installée sur cet ordinateur.",
  ERR_WEBEID_VERSION_MISMATCH: "L'extension et l'application Web eID ne sont pas à la même version : mettez-les à jour.",
  ERR_WEBEID_CONTEXT_INSECURE: 'La lecture eID exige une adresse en https.',
};

export const WEB_EID_LINKS = {
  site: 'https://web-eid.eu/',
  chrome: 'https://chromewebstore.google.com/detail/web-eid/ncibgoaomkmdpilpocfeponihegamlic',
  firefox: 'https://addons.mozilla.org/firefox/addon/web-eid-webextension/',
  middleware: 'https://eid.belgium.be/fr',
};

export class WebEidError extends Error {
  constructor(code, detail) {
    super(MESSAGES[code] || detail || 'La carte eID n\'a pas pu être lue.');
    this.name = 'WebEidError';
    this.code = code;
  }
}

const pending = new Set();

function request(action, params, timeout) {
  if (!window.isSecureContext) return Promise.reject(new WebEidError('ERR_WEBEID_CONTEXT_INSECURE'));
  if (pending.has(action)) return Promise.reject(new WebEidError('ERR_WEBEID_ACTION_PENDING'));
  pending.add(action);

  return new Promise((resolve, reject) => {
    const finish = (settle, value) => {
      clearTimeout(ackTimer);
      clearTimeout(replyTimer);
      window.removeEventListener('message', onMessage);
      pending.delete(action);
      settle(value);
    };
    const onMessage = (event) => {
      // Une iframe ou une autre fenêtre ne doit pas pouvoir imiter l'extension.
      if (event.source !== window || event.origin !== window.location.origin) return;
      const message = event.data;
      if (message?.action === `${action}-ack`) clearTimeout(ackTimer);
      else if (message?.action === `${action}-success`) finish(resolve, message);
      else if (message?.action === `${action}-failure`) {
        console.warn('Web eID :', message.error);
        finish(reject, new WebEidError(message.error?.code));
      }
    };
    const ackTimer = setTimeout(
      () => finish(reject, new WebEidError('ERR_WEBEID_EXTENSION_UNAVAILABLE')), ACK_TIMEOUT);
    const replyTimer = setTimeout(
      () => finish(reject, new WebEidError('ERR_WEBEID_ACTION_TIMEOUT')), timeout);

    window.addEventListener('message', onMessage);
    window.postMessage({ action, libraryVersion: PROTOCOL_VERSION, ...params }, window.location.origin);
  });
}

/** Versions installées, ou WebEidError si l'extension ou l'application manque. */
export async function getWebEidStatus() {
  const { extension, nativeApp } = await request('web-eid:status', {}, STATUS_TIMEOUT);
  return { extension, nativeApp };
}

/** @returns {Promise<{nationalNumber: string, lastName: string, firstName: string}>} */
export async function readCardWithWebEid(lang = 'fr') {
  const { certificate } = await request('web-eid:get-signing-certificate', { options: { lang } }, READ_TIMEOUT);
  if (!certificate) throw new WebEidError(null, 'La carte ne contient pas de certificat de signature.');
  let subject;
  try {
    subject = readCertificateSubject(certificate);
  } catch (error) {
    console.error('Certificat eID illisible :', error);
    throw new WebEidError(null, 'Le certificat de la carte est illisible. Importez un fichier .eid ou saisissez le NISS.');
  }
  return {
    // Certains pays préfixent le numéro (« PNOBE-… ») : seuls les chiffres comptent.
    nationalNumber: (subject.serialNumber || '').replace(/\D/g, ''),
    lastName: subject.surname || '',
    firstName: subject.givenName || '',
  };
}
