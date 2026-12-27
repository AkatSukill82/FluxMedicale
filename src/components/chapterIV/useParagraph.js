import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { LANG } from '@/i18n/language';
import { readParagraph } from './conditions';

/** L'arrêté existe en français et en néerlandais. */
export const TEXT_LANG = LANG === 'nl' ? 'nl' : 'fr';
const FILES = { fr: () => import('../../data/sam/chapitre4.fr.json'), nl: () => import('../../data/sam/chapitre4.nl.json') };

async function loadParagraph(code) {
  const own = (await FILES[TEXT_LANG]()).default;
  // Le texte du jour, s'il a changé depuis la publication de l'app. Sans réponse, celui de l'app sert, avec sa date.
  const latest = await base44.functions.invoke('samList', { version: own.version, paragraph: code, lang: TEXT_LANG })
    .then(({ data }) => data?.file, () => null);
  return readParagraph(latest, code, TEXT_LANG) || readParagraph(own, code, TEXT_LANG);
}

/** Conditions officielles d'un paragraphe. `paragraph` vaut `null` si SAM ne le connaît pas. */
export function useParagraph(code) {
  const { data = null, isLoading, isError, refetch } = useQuery({
    queryKey: ['sam-paragraph', code], queryFn: () => loadParagraph(code), enabled: !!code,
    staleTime: 60 * 60_000, gcTime: Infinity, retry: false, refetchOnWindowFocus: false,
  });
  return { paragraph: data, isLoading, isError, retry: refetch };
}
