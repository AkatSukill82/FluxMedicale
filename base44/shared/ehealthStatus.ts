import { addDays, brusselsDate, brusselsInstant, timeToMinutes } from './brussels.ts';

/**
 * État des services belges de santé en ligne, lu sur le site officiel eHealth Status.
 *
 * Contenu libre de droits ; la source et la date sont affichées à côté. Le site n'a pas d'API :
 * ses pages sont lues telles quelles. Ce qui n'est pas reconnu vaut « inconnu », jamais « ok ».
 *
 * `/fr/dashboard` surveille les vrais services. `/fr/dashboard-int` est la plateforme d'essai
 * des éditeurs de logiciels : ses pannes ne touchent aucun médecin.
 */
export const SOURCE = 'https://status.ehealth.fgov.be';

export type State = 'ok' | 'gene' | 'panne' | 'inconnu';
export type Status = { updatedAt: string | null; services: Record<string, State>; incidents: Incident[]; works: Work[] };
type Topic = { services: string[]; mutualities: string[] };
export type Incident = Topic & { title: string; url: string; state: State; startedAt: string | null; endedAt: string | null; isOver: boolean };
export type Work = Topic & { title: string; url: string; startsAt: string; endsAt: string };

/** Lignes du tableau officiel derrière chaque service dont se sert un médecin. */
const ON_DASHBOARD: Record<string, RegExp[]> = {
  connexion: [/^eHealth IDP/, /^WebService STS/, /IAM Connect - Token/, /IAM Connect - eXchange/],
  recipE: [/^Recip-e Prescriber/],
  sam: [/^SAM v2$/],
  chapterIV: [/^Civars/],
  ehealthBox: [/^WebService eHealthBox/],
  hub: [/^WebService Metahub/, /^WebService Consent/, /^WebService Therlink/],
  vaccinnet: [/^Vaccinnet$/],
  consultRN: [/RNConsult/, /^WebService IdSupport/],
};

/** Mots des incidents et des travaux, écrits en anglais ou en français, qui désignent un service. */
const TOPICS: [string, RegExp][] = [
  ['myCareNet', /mycarenet|\b(?:io|oa) ?\d00\b|gmf|e-?dmg|e-?fact\b|e-?attest|tarification|insurabilit|assurabilit/i],
  ['chapterIV', /chapter iv|chapitre iv|civars/i],
  ['recipE', /recip-?e\b/i],
  ['ehealthBox', /e-?healthbox/i],
  ['sam', /\bSAM\b/],
  ['hub', /metahub|\bhubs?\b|vitalink|abrumet|cozo|therlink|consent\b|r[ée]seau sant[ée]/i],
  ['vaccinnet', /vaccinnet/i],
  ['consultRN', /rnconsult|idsupport|national register|registre national/i],
  ['connexion', /\bsts\b|iam connect|\bidp\b|itsme|secure token/i],
];

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', rsquo: '’', ndash: '-', eacute: 'é', egrave: 'è' };
const plain = (html = ''): string => html
  .replace(/<[^>]+>/g, ' ')
  .replace(/&(?:#(\d+)|(\w+));/g, (whole, code, name) => (code ? String.fromCodePoint(Number(code)) : ENTITIES[name] ?? whole))
  .replace(/[–—]/g, '-')
  .replace(/\s+/g, ' ')
  .trim();

/** Un lien relatif du site officiel ; tout autre lien mène à sa page d'accueil. */
const link = (html: string): string => SOURCE + (/href="(\/fr\/(?:incidents|intervention)\/[\w/%().-]+)"/.exec(html)?.[1] ?? '/fr');

const topicOf = (text: string, impact = '', lead = ''): Topic => {
  const all = `${text} ${impact}`;
  const services = TOPICS.filter(([, words]) => words.test(all)).map(([service]) => service);
  // Le Collège intermutualiste gère MyCareNet, mais aussi un service pour les psychologues.
  const isMutual = /cin[- ]nic/i.test(`${lead} ${text}`) && !/mentalhealthcare/i.test(all);
  return {
    services: isMutual && !services.includes('myCareNet') ? ['myCareNet', ...services] : services,
    mutualities: [...new Set([...text.matchAll(/\b(?:io|oa) ?([1-9]00)\b/gi)].map((m) => m[1]))],
  };
};

/** « 24-12-2026 13:10:00 » ou « 21/12/2026- 13:30 », à l'heure belge. */
const instant = (text = ''): string | null => {
  const m = /(\d{2})[/-](\d{2})[/-](\d{4}|\d{2})\D+(\d{2}:\d{2})/.exec(text);
  return m && brusselsInstant(`${m[3].length === 2 ? '20' : ''}${m[3]}-${m[2]}-${m[1]}`, timeToMinutes(m[4])).toISOString();
};

const LIGHTS: Record<string, State> = { 'text-success': 'ok', 'text-warning': 'gene', 'text-danger': 'panne' };

/** Un service qui passe par plusieurs lignes n'est « en panne » que si toutes le sont. */
const together = (states: State[]): State => {
  const known = states.filter((state) => state !== 'inconnu');
  if (known.length === 0) return 'inconnu';
  if (known.every((state) => state === 'panne')) return 'panne';
  return known.some((state) => state !== 'ok') ? 'gene' : 'ok';
};

export function readDashboard(html: string): { updatedAt: string | null; services: Record<string, State> } {
  const lines = html.split('<li class="list-group-item">').slice(1).map((part) => ({
    name: plain(/<div>([\s\S]*?)<\/div>/.exec(part)?.[1]),
    state: LIGHTS[/class="status-state ([\w-]+)"/.exec(part)?.[1] ?? ''] ?? 'inconnu',
  }));
  return {
    updatedAt: instant(/mise à jour\s+([\d-]+ [\d:]+)/.exec(html)?.[1]),
    services: Object.fromEntries(Object.entries(ON_DASHBOARD).map(([service, names]) =>
      [service, together(lines.filter(({ name }) => names.some((pattern) => pattern.test(name))).map(({ state }) => state))])),
  };
}

export function readIncidents(html: string): Incident[] {
  return html.split('<article class="incident-item">').slice(1).map((part) => {
    const field = (name: string) => plain(new RegExp(`${name}</span>([\\s\\S]*?)</div>`).exec(part)?.[1]);
    const [badge = '', badgeText = ''] = /<span class="badge[^>]*>([^<]*)/.exec(part) ?? [];
    const title = plain(/<h2[\s\S]*?<\/h2>/.exec(part.replace(/<span class="badge[\s\S]*?<\/span>/, ''))?.[0]);
    const impact = plain(/<dt>Impact<\/dt>\s*<dd>([\s\S]*?)<\/dd>/.exec(part)?.[1]);
    const topic = topicOf(title, impact, field('Lead'));
    return {
      ...topic,
      title,
      url: link(part),
      // Une seule mutualité touchée : les autres patients ne le sont pas.
      state: (/major_outage/.test(impact) && topic.mutualities.length === 0 ? 'panne' : 'gene') as State,
      startedAt: instant(field('Start date')),
      endedAt: instant(field('End date')),
      isOver: /\bclosed\b/.test(badge) || /^\s*solved/i.test(badgeText),
    };
  }).filter(({ title }) => title);
}

/** Le site écrit « Il n'y a pas d'incidents en ce moment » quand rien n'est en cours. */
export const isCalm = (homeHtml: string): boolean => /pas d.incidents? en ce moment/i.test(plain(homeHtml));

export function readWorks(html: string): Work[] {
  const table = /<table id="planned"[\s\S]*?<\/table>/.exec(html)?.[0] ?? '';
  return table.split('<tr>').flatMap((row) => {
    const [impact, dates, title] = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
    if (!title || plain(impact) !== 'Business impact') return [];
    // « 19/12/26 20:00 - 20/12/26 00:00 », ou « 17/01/27 08:00 - 12:00 » le même jour.
    const [from, to = ''] = plain(dates).split(' - ');
    const startsAt = instant(from);
    const endsAt = instant(/^\d{2}:/.test(to) ? `${from.slice(0, 8)} ${to}` : to);
    if (!startsAt || !endsAt) return [];
    return [{ ...topicOf(plain(title)), title: plain(title), url: link(title), startsAt, endsAt }];
  });
}

const WORST: State[] = ['inconnu', 'ok', 'gene', 'panne'];
const worst = (a: State, b: State): State => (WORST.indexOf(a) > WORST.indexOf(b) ? a : b);
const HOUR = 3_600_000;

/**
 * @param pages  pages du site officiel ; null pour celle qui n'a pas pu être lue
 * @returns l'état de chaque service, les incidents en cours ou finis depuis hier, et les travaux des 14 prochains jours
 */
export function readStatus(pages: Record<'dashboard' | 'home' | 'incidents' | 'works', string | null>, now = new Date()): Status {
  const { updatedAt, services } = readDashboard(pages.dashboard ?? '');
  // Un tableau figé depuis des heures ne dit plus rien de maintenant.
  const isFresh = updatedAt !== null && now.getTime() - Date.parse(updatedAt) < 3 * HOUR;
  const states: Record<string, State> = Object.fromEntries(Object.entries(services).map(([service, state]) => [service, isFresh ? state : 'inconnu']));

  const yesterday = brusselsInstant(addDays(brusselsDate(now), -1), 0).getTime();
  const incidents = readIncidents(pages.incidents ?? '')
    .filter(({ isOver, endedAt, startedAt }) => !isOver || Date.parse(endedAt ?? startedAt ?? '') >= yesterday);
  const ongoing = incidents.filter(({ isOver }) => !isOver);

  // MyCareNet n'est pas dans le tableau : seuls les incidents publiés en parlent.
  states.myCareNet = isCalm(pages.home ?? '') || (ongoing.length > 0 && pages.home !== null) ? 'ok' : 'inconnu';
  for (const { services: touched, state } of ongoing) for (const service of touched) states[service] = worst(states[service], state);

  const works = readWorks(pages.works ?? '')
    .filter(({ startsAt, endsAt }) => Date.parse(endsAt) > now.getTime() && Date.parse(startsAt) < now.getTime() + 14 * 24 * HOUR)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return { updatedAt, services: states, incidents, works };
}
