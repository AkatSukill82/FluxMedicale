import { base44 } from '@/api/base44Client';
import { removeIdentity } from '@/lib/ai';
import { APP_VERSION, isNewer } from '@/lib/version';
import { maskCapitals, patientsNamed, possibleNames } from './names';

export const MAX_TEXT = 2000;
export const IMPACTS = [['bloque', 'Je suis bloqué'], ['gene', 'Ça me gêne'], ['detail', 'Un détail']];
export const PRIORITIES = { 1: 'Urgent', 2: 'Important', 3: 'Normal' };
export const isOpen = ({ status }) => !['fait', 'refuse'].includes(status);

/** Où en est ce retour, dit à la personne qui l'a envoyé. */
export function progressOf({ status, fixed_in: version }) {
  if (status === 'refuse') return 'Pas prévu';
  if (status === 'valide') return 'Prévu';
  if (status !== 'fait') return 'Reçu';
  if (!version) return 'Fait';
  return isNewer(version) ? `Arrive avec la version ${version}` : `Fait, version ${version}`;
}

/** Page ouverte, avec l'onglet mais sans le patient. */
export function currentPage({ pathname, search } = window.location) {
  const tab = new URLSearchParams(search).get('tab');
  return `${pathname.replace(/^\/+/, '') || 'Dashboard'}${tab ? `/${tab}` : ''}`;
}

const browserName = () => {
  const [, name, version] = /(Edg|Firefox|Chrome|Version)\/(\d+)/.exec(navigator.userAgent.replace(/Chrome\/\S+ (?=.*Edg)/, '')) || [];
  return name && `${{ Edg: 'Edge', Version: 'Safari' }[name] || name} ${version}`;
};

const call = async (body) => (await base44.functions.invoke('feedback', body)).data;

/** Retire du texte l'identité du patient ouvert et des patients cités par leur nom. */
async function withoutPatients(text) {
  const openId = new URLSearchParams(window.location.search).get('patient');
  const names = possibleNames(text);
  try {
    const { Patient } = base44.entities;
    const [opened, all] = await Promise.all([
      openId ? Patient.get(openId) : null,
      names.size ? Patient.list('-created_date', 5000, 0, ['id', 'name']) : [],
    ]);
    return [opened, ...patientsNamed(names, all)].reduce((result, patient) => removeIdentity(result, patient), text);
  } catch {
    // Impossible de vérifier : dans le doute, tout ce qui ressemble à un nom part.
    return maskCapitals(removeIdentity(text, null));
  }
}

/** Envoie un retour. L'identité des patients est retirée ici, avant de quitter l'appareil. */
export async function sendFeedback({ kind, impact, text }) {
  return call({
    action: 'send', kind, impact, text: (await withoutPatients(text)).slice(0, MAX_TEXT),
    page: currentPage(), app_version: APP_VERSION, screen: `${window.innerWidth}x${window.innerHeight}`, browser: browserName(),
  });
}

export const updateFeedback = (id, values) => call({ action: 'update', id, ...values });

/** Message du serveur quand il explique le refus, sinon une phrase simple. */
export const errorText = (error) => {
  const { status, data } = error?.response || {};
  return status >= 400 && status < 500 && data?.error ? data.error : "Ce n'est pas envoyé. Vérifiez la connexion, puis réessayez.";
};
