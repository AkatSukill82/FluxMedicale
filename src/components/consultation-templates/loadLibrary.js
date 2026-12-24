import { addPhrases, isTranslating } from '@/i18n/translate';
import { lazyPage } from '@/lib/lazyPage';

/**
 * Les modèles fournis pèsent lourd : ils arrivent avec la bibliothèque, à sa première ouverture, et leur
 * traduction avec eux. Sans elle, ils restent en français.
 */
export default lazyPage(async () => {
  const [library, dutch] = await Promise.all([
    import('./TemplateLibrary'),
    isTranslating() && import('@/i18n/nl.modeles.json').catch((error) => console.error('Modèles non traduits :', error)),
  ]);
  if (dutch) addPhrases(Object.entries(dutch.default.phrases));
  return library;
});
