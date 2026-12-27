import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import data from '../e2e/data.js';
import { startServer } from '../e2e/server.js';
import { officialSite, onlyOfficialSite } from '../fixtures/ehealthPages.js';

const DIST = fileURLToPath(new URL(`../../${process.env.E2E_BUILD || 'node_modules/.cache/fluxmed-e2e'}/`, import.meta.url));
export const SIZES = {
  wide: { viewport: { width: 1920, height: 1000 } },
  computer: { viewport: { width: 1366, height: 768 } },
  tablet: { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true },
  phone: { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true },
};
const PLATFORM = 'https://base44.app';
/** Bruits du navigateur sans rapport avec l'application. */
const NOISE = /favicon|net::ERR_|Failed to load resource|websocket|TransportError|connect_error|^error Error: timeout/i;

/** Edge ou Chrome déjà installé ; `BROWSER_PATH` pour en choisir un autre. */
async function launch() {
  const options = { args: ['--disable-gpu'] };
  if (process.env.BROWSER_PATH) return chromium.launch({ ...options, executablePath: process.env.BROWSER_PATH });
  return chromium.launch({ ...options, channel: 'chrome' }).catch(() => chromium.launch({ ...options, channel: 'msedge' }));
}

/**
 * Démarre le faux Base44 et un navigateur pour un fichier d'essais.
 *
 * @param {import('node:test').TestContext} t
 * @param {{ changes?: object, faults?: object, hasOutage?: boolean, files?: Record<string, Uint8Array> }} [options]
 *   `hasOutage` : services eHealth en panne ; `files` : contenu des fichiers privés, par identifiant
 * @returns {Promise<{ server: object, open: (person: string | null, path: string, options?: object) => Promise<import('playwright-core').Page>, problems: string[] }>}
 *   `problems` reçoit les erreurs JavaScript, les refus d'accès et les écritures non conformes
 */
export async function startApp(t, { changes = {}, faults, hasOutage = false, files = {} } = {}) {
  if (!fs.existsSync(`${DIST}index.html`)) throw new Error('Application non compilée : lancez « npm run test:e2e ».');
  const official = onlyOfficialSite(officialSite(hasOutage));
  // Le stockage de Base44, tel que l'atteint une fonction serveur : voir tests/support/functions.js.
  const STORAGE = 'https://stockage.test/';
  globalThis.fetch = async (url) => {
    if (!String(url).startsWith(STORAGE)) return official(url);
    const content = files[decodeURIComponent(String(url).slice(STORAGE.length))];
    return content ? new Response(content) : new Response('', { status: 404 });
  };
  const problems = [];
  const server = await startServer({ dist: DIST, data: { ...data, ...changes }, faults });
  const browser = await launch();
  t.after(async () => {
    // Une demande encore en route à la fermeture ne concerne plus l'essai.
    await Promise.all(browser.contexts().map((context) => context.unrouteAll({ behavior: 'ignoreErrors' })));
    await browser.close();
    await server.stop();
  });

  const open = async (person, path, { size = 'computer', language = 'fr', hasReminder = false } = {}) => {
    // Le premier affichage suit la langue du navigateur.
    const context = await browser.newContext({ ...SIZES[size], locale: `${language}-BE`, timezoneId: 'Europe/Brussels' });
    // Une session ouverte la veille se ferme : celle-ci vient de commencer.
    // Le rappel des baromètres dépend de la date du jour : il ne s'ouvre que dans l'essai qui le demande.
    await context.addInitScript((isSeen) => {
      try {
        sessionStorage.setItem('fluxmed_connexion', String(Date.now()));
        if (isSeen) sessionStorage.setItem('fluxmed_rappel_barometres', '1');
      } catch { /* page vide */ }
    }, !hasReminder);
    // Rien ne sort de l'ordinateur pendant un essai ; l'adresse de Base44 mène au faux serveur.
    await context.route((url) => url.origin !== server.url, async (route) => {
      const address = route.request().url();
      if (!address.startsWith(PLATFORM)) return route.abort();
      return route.fulfill({ response: await route.fetch({ url: address.replace(PLATFORM, server.url) }) });
    });
    // Les connexions en temps réel ne passent pas par la règle précédente : aucune n'est ouverte.
    await context.routeWebSocket(/.*/, (socket) => socket.close());
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (error) => problems.push(`${path} : ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error' && !NOISE.test(message.text())) problems.push(`${path} : ${message.text().slice(0, 300)}`);
    });
    const query = new URLSearchParams({ app_id: 'test', server_url: server.url, ...(person && { access_token: person }) });
    await page.goto(`${server.url}/${path}${path.includes('?') ? '&' : '?'}${query}`);
    return page;
  };
  const serverProblems = () => server.events.filter(([kind]) => ['ERR', 'WARN', 'REFUS'].includes(kind)).map((event) => event.join(' '));
  return { server, open, problems, serverProblems };
}

/** Attend une condition côté serveur, par exemple une fiche enregistrée. */
export async function eventually(check, message, timeout = 8000) {
  const end = Date.now() + timeout;
  for (;;) {
    const result = await check();
    if (result) return result;
    if (Date.now() > end) throw new Error(`Délai dépassé : ${message}`);
    await new Promise((done) => { setTimeout(done, 100); });
  }
}
