import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { ask } from '@/components/ask';
import { plainError } from '@/lib/plainError';
import { useI18n } from '../i18n/i18nContext';
import { readEidFile } from './eidFile';
import { isAutoReadEnabled, readInsertedCard } from './eidHelper';
import { openPatientFromCard } from './openPatientFromCard';
import { readCardWithWebEid } from './webEidService';

const SETUP_ERRORS = [
  'ERR_WEBEID_EXTENSION_UNAVAILABLE',
  'ERR_WEBEID_NATIVE_UNAVAILABLE',
  'ERR_WEBEID_VERSION_MISMATCH',
];

/** Rappel avant toute lecture : la carte se lit avec l'accord de la personne. */
const confirmCardConsent = (withAddress) => ask({
  title: 'Lire la carte eID ?',
  text: 'En continuant, vous confirmez que le patient vous a remis sa carte et qu\'il est d\'accord.\n\n'
    + 'Le logiciel reprend son nom, ses prénoms, son numéro national, sa date de naissance et son sexe'
    + `${withAddress ? ', et son adresse si le dossier n\'en a pas' : ''}. Jamais la photo.`,
  confirm: 'Lire la carte',
});

/**
 * Lecture d'une carte eID, puis ouverture ou création du dossier.
 * Statuts : MATCH, CREATED, DUPLICATES, CANCELLED, SETUP (Web eID absent), ERROR.
 */
export function useEIDReader() {
  const { t, locale } = useI18n();
  const queryClient = useQueryClient();
  const [isReading, setIsReading] = useState(false);

  const run = useCallback(async (readCard, source) => {
    setIsReading(true);
    try {
      const result = await openPatientFromCard(await readCard(), source);
      if (result.status !== 'DUPLICATES') {
        toast.success(result.addressAdded ? "Dossier ouvert, adresse reprise de la carte"
          : t(result.status === 'CREATED' ? 'success.patientCreated' : 'success.patientOpened'));
        queryClient.invalidateQueries({ predicate: ({ queryKey }) => /patient/i.test(String(queryKey?.[0])) });
      }
      return result;
    } catch (error) {
      if (error.code === 'ERR_WEBEID_USER_CANCELLED') return { status: 'CANCELLED' };
      toast.error(plainError(error), { duration: 7000 });
      return { status: SETUP_ERRORS.includes(error.code) ? 'SETUP' : 'ERROR', error: plainError(error) };
    } finally {
      setIsReading(false);
    }
  }, [queryClient, t]);

  const readEID = useCallback(async () => {
    // Le programme de lecture va plus vite, donne l'adresse et n'ouvre aucune fenêtre.
    if (isAutoReadEnabled()) {
      setIsReading(true);
      try {
        const card = await readInsertedCard();
        return await run(async () => card, 'lecteur FluxMed');
      } catch (error) {
        if (error.code !== 'ABSENT' && error.code !== 'REFUSE') {
          toast.info(plainError(error));
          return { status: 'ERROR', error: plainError(error) };
        }
      } finally {
        setIsReading(false);
      }
    }
    return await confirmCardConsent(false) ? run(() => readCardWithWebEid(locale), 'Web eID') : { status: 'CANCELLED' };
  }, [run, locale]);
  const importEidFile = useCallback(async (file) => (await confirmCardConsent(true)
    ? run(() => readEidFile(file), 'fichier .eid')
    : { status: 'CANCELLED' }), [run]);

  return { isReading, readEID, importEidFile };
}
