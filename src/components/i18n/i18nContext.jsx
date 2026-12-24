import { LANG, setLanguage } from '@/i18n/language';
import { keyText } from '@/i18n/start';

/** Texte d'une clé dans la langue de l'interface, en français s'il manque. `{{nom}}` reçoit sa valeur. */
const t = (key, params = {}) => (keyText(key) ?? key)
  .replace(/\{\{(\w+)\}\}/g, (match, name) => (params[name] !== undefined ? params[name] : match));

const i18n = { locale: LANG, setLocale: setLanguage, t };

/** Une phrase écrite en français dans le code se traduit toute seule (src/i18n) : ces clés ne servent qu'aux écrans qui les ont déjà. */
export const useI18n = () => i18n;
