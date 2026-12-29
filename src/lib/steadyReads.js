import { statusOf } from './plainError.js';

/** Une fiche entière. Même limite partout : deux écrans qui lisent la même liste ne font alors qu'une demande. */
export const WHOLE_RECORD = 5000;

const AT_ONCE = 10;
/** Trop de demandes, ou serveur débordé : la lecture n'a rien changé, elle peut repartir. */
const BUSY = [429, 502, 503, 504];
const WAITS = [1_000, 2_000, 4_000, 8_000, 15_000];
const LONGEST = 30_000;
const READS = ['list', 'filter', 'get'];

const pauseFor = (error, attempt) => {
  const asked = Number(error?.originalError?.response?.headers?.['retry-after']) * 1000;
  return Math.min(LONGEST, Math.max(WAITS[attempt], asked || 0));
};

/**
 * Lit les fiches sans déborder le serveur.
 *
 * Un dossier de patient s'ouvre avec plusieurs dizaines de lectures. Envoyées d'un coup, le serveur en refuse une
 * partie, et le médecin voit « Pas lu ». Ici : quelques lectures à la fois, une seule pour deux demandes pareilles,
 * et une lecture refusée repart après une pause commune à toutes.
 */
export function steadyReads(client, { wait = (ms) => new Promise((done) => { setTimeout(done, ms); }) } = {}) {
  const { entities, functions } = client;
  const queue = [];
  let running = 0;
  let pauses = 0;
  const shared = new Map();

  const next = () => {
    while (!pauses && running < AT_ONCE && queue.length) {
      running += 1;
      queue.shift()();
    }
  };
  const pause = (ms) => {
    pauses += 1;
    wait(ms).then(() => { pauses -= 1; next(); });
  };
  const read = async (run) => {
    for (let attempt = 0; ; attempt += 1) {
      await new Promise((go) => { queue.push(go); next(); });
      try {
        return await run();
      } catch (error) {
        if (!BUSY.includes(statusOf(error)) || attempt >= WAITS.length) throw error;
        pause(pauseFor(error, attempt));
      } finally {
        running -= 1;
        next();
      }
    }
  };
  const readOnce = (key, run) => {
    let reading = shared.get(key);
    if (!reading) {
      reading = read(run);
      shared.set(key, reading);
      const forget = () => { if (shared.get(key) === reading) shared.delete(key); };
      reading.then(forget, forget);
    }
    // Chacun sa liste : un écran qui la trie ne dérange pas l'autre.
    return reading.then((found) => (Array.isArray(found) ? [...found] : found));
  };
  /** Une lecture commencée avant un enregistrement ne sert pas à celui qui relit après. */
  const writing = (run) => async (...args) => {
    shared.clear();
    try {
      return await run(...args);
    } finally {
      shared.clear();
    }
  };

  functions.invoke = writing(functions.invoke.bind(functions));
  client.entities = new Proxy(entities, {
    get(target, name) {
      const entity = target[name];
      if (!entity || typeof entity !== 'object') return entity;
      return Object.fromEntries(Object.entries(entity).map(([method, run]) => {
        if (typeof run !== 'function' || method === 'subscribe') return [method, run];
        if (!READS.includes(method)) return [method, writing(run)];
        // Un compte se change aussi par `auth.updateMe`, qui ne passe pas ici.
        if (name === 'User') return [method, (...args) => read(() => run(...args))];
        return [method, (...args) => readOnce(JSON.stringify([name, method, args]), () => run(...args))];
      }));
    },
  });
  return client;
}
