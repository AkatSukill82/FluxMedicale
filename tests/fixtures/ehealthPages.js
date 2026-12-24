/** Extraits du site officiel status.ehealth.fgov.be, raccourcis, tels que lus le 24 décembre 2026. */

const LINES = [
  'eHealth IDP - Identity provider - Authorization management', 'WebService STS', 'IAM Connect - Token', 'IAM Connect - eXchange',
  'Recip-e Prescriber', 'Recip-e Executor', 'SAM v2', 'Civars', 'WebService eHealthBox', 'WebService Metahub', 'WebService Consent',
  'WebService Therlink', 'Vaccinnet', 'WebService RNConsult', 'WebService IdSupport',
];

/** @param {Record<string, string>} [lights]  couleur d'une ligne, « success » sinon */
export const dashboard = (lights = {}, updatedAt = '24-12-2026 13:10:00') => LINES.map((name) => `
  <li class="list-group-item">
    <div>
      ${name}
    </div>
    <small class="status-state text-${lights[name] || 'success'}" data-toggle="tooltip" title="" data-original-title="
      Dernière mise à jour ${updatedAt}"><img src="/icon.svg" alt=""></small>
  </li>`).join('');

export const CALM = '<div><h3>Tout va bien ! Il n’y a pas d’incidents en ce moment.</h3></div>';
export const BUSY = '<div><h3>Incidents en cours</h3></div>';

export const incident = ({ title, impact = '', lead = 'CIN-NIC', start = '24/12/2026- 12:30', end = '', badge = 'open' }) => `
  <article class="incident-item">
    <h2 ><a href="/fr/incidents/2026/12/24/85778/x">
      ${title} <span class="badge ${badge}">${badge === 'closed' ? 'Solved' : 'Open'}</span>
    </a></h2>
    <div><span class="dt mr-1">Start date</span> ${start}   </div>
    ${end && `<div><span class="dt mr-1">End date</span> ${end}   </div>`}
    <div><span class="dt mr-1">Lead</span> ${lead}
    </div>
    <dl><dt>Impact</dt>
      <dd><p>${impact}</p></dd></dl>
  </article>`;

export const works = (...rows) => `<table id="planned" class="table"><tbody>${rows.map(([impact, dates, title]) => `<tr>
  <td class="text-center">${impact}</td>
  <td data-order="x">        ${dates}
</td>
  <td><a href="/fr/intervention/mTfEgqIBU8mblbhmNXzy">${title}</a></td>
</tr>`).join('')}</tbody></table>`;

const inBelgium = (date, options) => new Intl.DateTimeFormat('fr-BE', { timeZone: 'Europe/Brussels', ...options }).format(date);
const dayAndTime = (date, year = 'numeric') => [
  inBelgium(date, { day: '2-digit', month: '2-digit', year }), inBelgium(date, { hour: '2-digit', minute: '2-digit' }),
];

/** Le site officiel maintenant : tout va bien, ou Recip-e arrêté, une mutuelle perturbée et des travaux demain. */
export function officialSite(isTroubled = false) {
  const [day, time] = dayAndTime(new Date());
  const updatedAt = `${day.replaceAll('/', '-')} ${time}:00`;
  if (!isTroubled) return { '/fr/dashboard': dashboard({}, updatedAt), '/fr': CALM, '/fr/incidents': '', '/fr/interventions': works() };
  const tomorrow = dayAndTime(new Date(Date.now() + 86_400_000), '2-digit').join(' ');
  return {
    '/fr/dashboard': dashboard({ 'Recip-e Prescriber': 'danger' }, updatedAt),
    '/fr': BUSY,
    '/fr/incidents': incident({ title: 'OA300 Multiples services down', impact: 'GMF: major_outage<br />Tarification: major_outage', start: `${day}- ${time}` }),
    '/fr/interventions': works(['Business impact', `${tomorrow} - ${tomorrow}`, 'eHealthBox - Maintenance']),
  };
}

/** Réseau coupé, sauf pour ces pages du site officiel : un texte, ou un statut d'erreur. */
export const onlyOfficialSite = (pages) => async (url) => {
  const { origin, pathname } = new URL(url);
  const page = origin === 'https://status.ehealth.fgov.be' && pages[pathname];
  if (typeof page === 'number') return new Response('', { status: page });
  if (typeof page !== 'string') throw new Error('réseau coupé pendant les essais');
  return new Response(page);
};
