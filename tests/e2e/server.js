import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ApiError, createDatabase } from '../support/database.js';
import { officialSite, onlyOfficialSite } from '../fixtures/ehealthPages.js';
import { backend, loadFunction } from '../support/functions.js';

/**
 * Faux Base44 : sert l'application compilée et répond à son API, en mémoire.
 * Les règles d'accès, les schémas et les fonctions serveur sont ceux du projet.
 *
 * Connexion : mot de passe « le-bon-mot-de-passe », code « 123456 », lien « bon ». Le jeton
 * d'une session est l'identifiant de la personne, ou son rôle.
 */

const APP_ID = 'test';
const PASSWORD = 'le-bon-mot-de-passe';
const TYPES = {
  '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2',
};
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };

/** Réponse d'IA de la forme demandée, reconnaissable à l'écran. */
function fakeAnswer(schema) {
  if (!schema) return 'Texte IA';
  if (schema.enum) return schema.enum[0];
  if (schema.type === 'object') return Object.fromEntries(Object.entries(schema.properties || {}).map(([key, part]) => [key, fakeAnswer(part)]));
  if (schema.type === 'array') return [fakeAnswer(schema.items)];
  return { number: 1, integer: 1, boolean: true }[schema.type] ?? 'Texte IA';
}

/**
 * @param {object} options
 * @param {string} options.dist  application compilée
 * @param {object} options.data  fiches de départ, par entité
 * @param {number} [options.port]  0 : port libre
 * @param {boolean} [options.enforceRules]
 * @param {(line: string) => void} [options.log]
 * @param {{ failOnce?: string, lost?: string[], uploadDelay?: number, readsPerSecond?: number }} [options.faults]
 *   `failOnce` : première création refusée pour cette entité ; `lost` : demandes traitées
 *   mais dont la réponse se perd, par exemple « POST Consultation » ;
 *   `readsPerSecond` : au-delà, les lectures sont refusées, comme le fait Base44
 */
export async function startServer({ dist, data, port = 0, enforceRules = true, log = () => {}, faults = {} }) {
  const events = [];
  const record = (...parts) => {
    events.push(parts);
    log(parts.map((part) => (typeof part === 'string' ? part : JSON.stringify(part))).join(' '));
  };
  // Personne n'a encore d'accès ouvert, comme le jour de la mise en ligne : l'écran doit le demander.
  const database = createDatabase({ data, enforceRules, onEvent: record, access: undefined });
  const people = database.tables.User;
  const lost = [...(faults.lost || [])];
  let failOnce = faults.failOnce;
  let reads = [];
  const refuseCrowd = (name) => {
    if (!faults.readsPerSecond) return;
    const now = Date.now();
    reads = reads.filter((at) => now - at < 1000);
    if (reads.length >= faults.readsPerSecond) {
      record('DÉBORDÉ', name);
      throw new ApiError(429, 'Rate limit exceeded');
    }
    reads.push(now);
  };
  const isLost = (request) => {
    const index = lost.indexOf(request);
    if (index < 0) return false;
    lost.splice(index, 1);
    record('PERDUE', request);
    return true;
  };

  const personOf = (authorization) => {
    const token = (authorization || '').replace('Bearer ', '');
    return people.find((p) => p.id === token) || people.find((p) => p.role === token) || null;
  };
  backend.database = database;
  backend.userOf = (request) => personOf(request.headers.get('authorization'));
  /** E-mails partis. */
  const emails = [];
  const sendEmail = async (mail) => { emails.push(mail); return { success: true }; };
  backend.sendEmail = sendEmail;
  backend.askAi = async (request) => fakeAnswer(request.response_json_schema);

  async function entities(method, name, rest, url, body, user) {
    if (name === 'User' && rest === 'me') {
      if (!user) throw new ApiError(401, 'Unauthorized');
      return method === 'PUT' ? database.updateSelf(user, body) : structuredClone(user);
    }
    const entity = database.entity(name, user);
    if (method === 'GET') {
      refuseCrowd(name);
      if (rest && rest !== 'count' && !rest.startsWith('v2')) return entity.get(rest);
      const { searchParams: params } = url;
      const found = await entity.filter(
        JSON.parse(params.get('q') || '{}'), params.get('sort') || '-created_date',
        Number(params.get('limit')) || 5000, Number(params.get('skip')) || 0, params.get('fields')?.split(',') || null,
      );
      if (rest === 'count') return { count: found.length };
      return rest ? { items: found, has_more: false } : found;
    }
    if (method === 'PATCH' && rest === 'update-many') return entity.updateMany(body.query, body.data);
    if (method === 'POST') {
      if (failOnce === name) {
        failOnce = null;
        record('PANNE', name);
        throw new ApiError(500, 'panne simulée');
      }
      const created = rest === 'bulk' ? await entity.bulkCreate(body) : await entity.create(body);
      if (isLost(`POST ${name}`)) throw new ApiError(504, 'Gateway timeout');
      return created;
    }
    if (method === 'PUT') {
      const updated = await entity.update(rest, body);
      if (isLost(`PUT ${name}`)) throw new ApiError(504, 'Gateway timeout');
      return updated;
    }
    if (method === 'DELETE') return entity.delete(rest);
    throw new ApiError(405, method);
  }

  function auth(action, body) {
    record('AUTH', action, body.email || '');
    const person = people.find((p) => p.email === body.email);
    const isRight = body.password === PASSWORD;
    const session = (p) => ({ access_token: p.id, user: p });
    const email = body.email || '';
    switch (action) {
      case 'login':
        if (email.startsWith('bloque@')) throw new ApiError(429, 'Too many');
        if (email.startsWith('panne@')) throw new ApiError(500, 'x');
        if (email.startsWith('verif@')) return { mfa_required: true };
        if (email.startsWith('refus@')) return [403, { extra_data: { reason: 'user_not_registered' } }];
        if (email.startsWith('nouveau@') && isRight) throw new ApiError(403, 'Please verify your email');
        if (!person || !isRight) throw new ApiError(401, 'Invalid email or password');
        return session(person);
      case 'verify-otp':
        if (body.otp_code !== '123456') throw new ApiError(400, 'Invalid code');
        return session(person || people.find((p) => p.role === 'editor'));
      case 'reset-password':
        if (body.reset_token !== 'bon') throw new ApiError(400, 'Invalid or expired token');
        return { success: true };
      default:
        return { success: true };
    }
  }

  async function api(request, url, body) {
    const user = personOf(request.headers.authorization);
    const { pathname } = url;
    let match = pathname.match(/\/entities\/(\w+)(?:\/(.+))?$/);
    if (match) return entities(request.method, match[1], match[2], url, body, user);

    match = pathname.match(/\/functions\/(\w+)/);
    if (match) {
      record('FN', match[1], body.action || '');
      const handler = await loadFunction(match[1]);
      const response = await handler(new Request('https://essai.test', {
        method: 'POST', body: JSON.stringify(body), headers: { authorization: request.headers.authorization || '', 'X-Base44-App-Url': `http://${request.headers.host}` },
      }));
      return [response.status, await response.json()];
    }
    match = pathname.match(/integration-endpoints\/Core\/(\w+)/);
    if (match) {
      record('INT', match[1]);
      if (match[1].startsWith('Upload') && faults.uploadDelay) await new Promise((done) => { setTimeout(done, faults.uploadDelay); });
      // Payés en crédits : seules nos fonctions serveur les appellent.
      if (['InvokeLLM', 'SendEmail'].includes(match[1])) throw new ApiError(403, match[1]);
      return { file_url: 'https://example.com/f.pdf', file_uri: `prive/${events.length}`, signed_url: 'https://example.com/f.pdf', success: true };
    }
    match = pathname.match(/\/auth\/([\w-]+)$/);
    if (match) return auth(match[1], body);
    if (pathname.includes('/public-settings/')) return { id: APP_ID, public_settings: {} };
    if (pathname.includes('/conversations')) return request.method === 'POST' ? { id: 'c1', messages: [] } : [];
    return {};
  }

  function page(url, response) {
    if (url.pathname === '/login') {
      response.writeHead(200, { 'Content-Type': 'text/html' });
      return response.end('<h1>PAGE BASE44</h1>');
    }
    let file = path.join(dist, decodeURIComponent(url.pathname));
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      if (/\.\w+$/.test(url.pathname) && !url.pathname.endsWith('.html')) return response.writeHead(404).end();
      file = path.join(dist, 'index.html');
    }
    response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    return fs.createReadStream(file).pipe(response);
  }

  /** Fonction ouverte par une simple adresse, comme le lien d'agenda qu'un autre logiciel relit. */
  async function openFunction(name, request, response) {
    const answer = await (await loadFunction(name))(new Request(`http://${request.headers.host}${request.url}`, { method: request.method }));
    response.writeHead(answer.status, Object.fromEntries(answer.headers));
    response.end(await answer.text());
  }

  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://essai.test');
    if (request.method === 'OPTIONS') return response.writeHead(204, CORS).end();
    const opened = url.pathname.match(/^\/functions\/(\w+)$/);
    if (opened) return openFunction(opened[1], request, response);
    if (!url.pathname.startsWith('/api')) return page(url, response);

    // Allers-retours des pages de Base44 : connexion par Google et déconnexion.
    const from = url.searchParams.get('from_url') || '/';
    if (/\/auth\/(login|logout)$/.test(url.pathname) && request.method === 'GET') {
      const target = new URL(from, `http://${request.headers.host}`);
      if (url.pathname.endsWith('login')) target.searchParams.set('access_token', people.find((p) => p.role === 'editor').id);
      return response.writeHead(302, { ...CORS, Location: target.href }).end();
    }

    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk)).on('end', async () => {
      const send = (status, value) => {
        response.writeHead(status, { ...CORS, 'Content-Type': 'application/json' });
        response.end(JSON.stringify(value));
      };
      try {
        const text = Buffer.concat(chunks).toString();
        const result = await api(request, url, /^[[{]/.test(text) ? JSON.parse(text) : {});
        const isPair = Array.isArray(result) && typeof result[0] === 'number';
        send(...(isPair ? result : [200, result]));
      } catch (error) {
        if (!error.status) record('ERR', request.url, error.stack);
        send(error.status || 500, { message: error.message });
      }
    });
    return undefined;
  });
  await new Promise((ready) => { server.listen(port, ready); });
  return {
    url: `http://localhost:${server.address().port}`, tables: database.tables, database, events, emails,
    stop: () => new Promise((done) => { server.closeAllConnections(); server.close(done); }),
  };
}

// `node tests/e2e/server.js [port]` : essayer l'application à la main, sans toucher au vrai Base44.
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const { env } = process;
  const { fullFiles, withFullRecord } = await import('./fullRecord.js');
  const { people: { claire, tom } } = await import('./data.js');
  const { demoPatients } = await import('../../scripts/patients-essai/demo.mjs');
  const demo = demoPatients([tom, claire]);
  const all = Object.fromEntries([...new Set([...Object.keys(withFullRecord), ...Object.keys(demo.tables)])].map((name) => [name, [...(withFullRecord[name] || []), ...(demo.tables[name] || [])]]));
  const data = env.DATA ? (await import(pathToFileURL(env.DATA).href)).default : all;
  const output = env.LOG && fs.createWriteStream(env.LOG);
  const official = onlyOfficialSite(officialSite(!!env.OUTAGE));
  globalThis.fetch = async (url) => {
    const file = { ...fullFiles, ...demo.files }[decodeURIComponent(String(url).split('https://stockage.test/')[1] || '')];
    return file ? new Response(file) : official(url);
  };
  const { url } = await startServer({
    dist: env.DIST || 'dist', data, port: Number(process.argv[2]) || 5290, enforceRules: env.RLS !== '0',
    log: output ? (line) => output.write(`${line}\n`) : undefined,
    faults: { failOnce: env.FAIL_ONCE, lost: env.LOST?.replace(/_/g, ' ').split(','), uploadDelay: Number(env.SLOW_UPLOAD) || 0 },
  });
  console.log(`FluxMed simulé : ${url}\nMédecin : tom.maes@example.be, mot de passe : ${PASSWORD}`);
}
