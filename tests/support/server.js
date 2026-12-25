import assert from 'node:assert/strict';
import { createDatabase } from './database.js';
import { backend, loadFunction } from './functions.js';

export const DOCTOR = { id: 'u1', email: 'dr@test.be', full_name: 'Test Admin', role: 'admin', numero_inami: '1' };
export const SECRETARY = { id: 'u2', email: 'sec@test.be', full_name: 'Test Accueil', role: 'user' };
const ALL_ON = { ai_text_enabled: true, google_calendar_enabled: true, google_calendar_cabinet_id: 'u1', epi_collection_enabled: true, online_booking_enabled: true };

/**
 * Base neuve pour un essai. Les services facultatifs sont allumés, sauf avis contraire.
 *
 * @param {Record<string, object[]>} [data]
 * @param {object | null} [user]  personne connectée ; null : visiteur
 * @param {object} [options]  réglages de la base, par exemple `{ access: undefined }`
 * @returns `emails` : ceux qu'une fonction a envoyés ; pour un refus, remplacer `backend.sendEmail`
 */
export function setUp(data = {}, user = DOCTOR, options = {}) {
  const database = createDatabase({ ...options, data: { CabinetConfig: [{ id: 'cfg', ...ALL_ON }], User: [DOCTOR, SECRETARY], ...data } });
  backend.database = database;
  const emails = [];
  backend.sendEmail = async (mail) => { emails.push(mail); return { success: true }; };
  const signIn = (person) => { backend.userOf = () => person && database.tables.User.find((u) => u.id === person.id); };
  signIn(user);
  return { tables: database.tables, database, signIn, emails };
}

/** Appelle une fonction serveur comme le ferait l'application. */
export async function call(name, body, headers) {
  const handler = await loadFunction(name);
  const response = await handler(new Request('https://essai.test', {
    method: 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body),
  }));
  return { status: response.status, data: await response.json() };
}

/** Chacun accepte dans ses réglages ce qui attend son accord : un médecin du cabinet, puis la personne elle-même. */
export async function agreeToAll({ tables, signIn }) {
  // Le premier médecin installé répond ensuite pour les suivants : la demande change alors d'accord attendu.
  for (const { id, cabinet_id, user_id } of [...tables.CabinetEntry]) {
    for (let entry; (entry = tables.CabinetEntry.find((e) => e.id === id));) {
      const [side] = entry.attend;
      const doctor = tables.User.find((u) => u.cabinet_id === cabinet_id && u.cabinet_membre === 'oui' && u.role !== 'user' && u.id !== user_id);
      signIn(side === 'personne' ? { id: user_id } : doctor);
      const { status, data } = await call('cabinet', { action: 'answer_entry', entry_id: id, accept: true });
      assert.equal(status, 200, JSON.stringify(data));
    }
  }
}

/** Remplace le réseau : `answer(url, options)` renvoie ce que le service aurait répondu. */
export function stubNetwork(t, answer) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const request = { url: String(url), method: options.method || 'GET', body: typeof options.body === 'string' && options.body.startsWith('{') ? JSON.parse(options.body) : null };
    calls.push(request);
    return Response.json(...[answer(request)].flat());
  });
  return calls;
}

const toMs = (at) => (typeof at === 'number' ? at : Date.parse(at));

/** Horloge arrêtée à cette heure ; `clock.setTime` la fait avancer. */
export function stopClock(t, at) {
  t.mock.timers.enable({ apis: ['Date'], now: toMs(at) });
  return { setTime: (next) => t.mock.timers.setTime(toMs(next)) };
}

export const refused = (promise, status = 403) => assert.rejects(promise, (error) => error.status === status);
