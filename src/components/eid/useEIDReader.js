import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../i18n/i18nContext';
import { readEidFile } from './eidFile';
import { openPatientFromCard } from './openPatientFromCard';
import { readCardWithWebEid } from './webEidService';

const SETUP_ERRORS = [
  'ERR_WEBEID_EXTENSION_UNAVAILABLE',
  'ERR_WEBEID_NATIVE_UNAVAILABLE',
  'ERR_WEBEID_VERSION_MISMATCH',
];

/**
 * Lecture d'une carte eID, puis ouverture ou création du dossier.
 * Statuts : MATCH, CREATED, DUPLICATES, CANCELLED, SETUP (Web eID absent), ERROR.
 */
export function useEIDReader() {
  const { t, locale } = useI18n();
  const queryClient = useQueryClient();
  const [isReading, setIsReading] = useState(false);

  const run = useCallback(async (readCard) => {
    setIsReading(true);
    try {
      const result = await openPatientFromCard(await readCard());
      if (result.status !== 'DUPLICATES') {
        toast.success(result.addressAdded ? "Dossier ouvert, adresse reprise de la carte"
          : t(result.status === 'CREATED' ? 'success.patientCreated' : 'success.patientOpened'));
        queryClient.invalidateQueries({ predicate: ({ queryKey }) => /patient/i.test(String(queryKey?.[0])) });
      }
      return result;
    } catch (error) {
      if (error.code === 'ERR_WEBEID_USER_CANCELLED') return { status: 'CANCELLED' };
      toast.error(error.message, { duration: 7000 });
      return { status: SETUP_ERRORS.includes(error.code) ? 'SETUP' : 'ERROR', error: error.message };
    } finally {
      setIsReading(false);
    }
  }, [queryClient, t]);

  const readEID = useCallback(() => run(() => readCardWithWebEid(locale)), [run, locale]);
  const importEidFile = useCallback((file) => run(() => readEidFile(file)), [run]);

  return { isReading, readEID, importEidFile };
}
