import { LANG } from '@/i18n/language';
import { addPhrases, isTranslating } from '@/i18n/translate';
import { lazyPage } from '@/lib/lazyPage';

const TRANSLATED = { nl: () => import('@/i18n/nl.modeles.json'), en: () => import('@/i18n/en.modeles.json') };

/**
 * Les modèles fournis pèsent lourd : ils arrivent avec la bibliothèque, à sa première ouverture, et leur
 * traduction avec eux. Sans elle, ils restent en français.
 */
export default lazyPage(async () => {
  const [library, translated] = await Promise.all([
    import('./TemplateLibrary'),
    isTranslating() && TRANSLATED[LANG]().catch((error) => console.error('Modèles non traduits :', error)),
  ]);
  if (translated) addPhrases(Object.entries(translated.default.phrases));
  return library;
});
