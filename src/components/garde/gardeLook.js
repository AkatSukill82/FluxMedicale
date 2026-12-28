import { endOfDay, format, isValid, startOfDay, subDays, subMonths } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';

/** Une teinte par genre de garde. Le rouge reste aux urgences vitales. */
export const GARDE_TYPES = {
  semaine_nuit: { label: 'Semaine nuit', court: 'Nuit', color: 'bg-blue-100 text-blue-700', bar: 'bg-blue-300', hours: '20h-8h' },
  weekend_jour: { label: 'Weekend jour', court: 'W-E jour', color: 'bg-orange-100 text-orange-700', bar: 'bg-orange-300', hours: '8h-20h' },
  weekend_nuit: { label: 'Weekend nuit', court: 'W-E nuit', color: 'bg-purple-100 text-purple-700', bar: 'bg-purple-300', hours: '20h-8h' },
  jour_ferie: { label: 'Jour férié', court: 'Férié', color: 'bg-yellow-100 text-yellow-700', bar: 'bg-yellow-300', hours: '8h-8h' },
  '1733': { label: 'Garde 1733', court: '1733', color: 'bg-green-100 text-green-700', bar: 'bg-green-300', hours: 'Variable' },
};
const TYPE_INCONNU = { label: 'Garde', court: 'Garde', color: 'bg-secondary text-foreground', bar: 'bg-blue-300', hours: '' };
export const typeGarde = (garde) => GARDE_TYPES[garde?.type_garde] || TYPE_INCONNU;

export const URGENCE_LEVELS = {
  faible: { label: 'Faible', color: 'bg-green-100 text-green-700', bar: 'bg-green-300' },
  moyenne: { label: 'Moyenne', color: 'bg-yellow-100 text-yellow-700', bar: 'bg-yellow-300' },
  haute: { label: 'Haute', color: 'bg-orange-100 text-orange-700', bar: 'bg-orange-300' },
  vitale: { label: 'Vitale', color: 'bg-red-100 text-red-700', bar: 'bg-red-300' },
};

export const PERIODES = { all: 'Toutes périodes', week: '7 derniers jours', month: '30 derniers jours', quarter: '3 derniers mois', year: '12 derniers mois' };

export const debutPeriode = (periode) => {
  const maintenant = new Date();
  return { week: subDays(maintenant, 7), month: subDays(maintenant, 30), quarter: subMonths(maintenant, 3), year: subMonths(maintenant, 12) }[periode] || null;
};

/** Une garde annulée ou reprise par un confrère n'est plus à assurer. */
export const estActive = (garde) => !['annulee', 'remplacee'].includes(garde.status);

/** Une garde de nuit ou de week-end couvre plusieurs jours du calendrier. */
export const couvreLeJour = (garde, jour) => new Date(garde.date_debut) <= endOfDay(jour) && new Date(garde.date_fin) > startOfDay(jour);

export const formatDate = (valeur, modele) => {
  const date = new Date(valeur || NaN);
  return isValid(date) ? format(date, modele, { locale: dateLocale }) : '--';
};
