import { useState, useEffect, useCallback, useRef } from 'react';
import { DRAFT_KEY_PREFIX } from '@/lib/account';

const AUTOSAVE_DELAY_MS = 2000;
const DRAFT_LINKED = 'fluxmed:brouillon-lie';

/**
 * Brouillon gardé sur le poste, par patient, 2 secondes après chaque saisie. Il
 * disparaît à la déconnexion : ConsultationWorkflow en garde aussi une copie dans
 * le dossier.
 */
export default function useConsultationDraft(patientId) {
  const [hasDraft, setHasDraft] = useState(false);
  const [draftData, setDraftData] = useState(null);
  const timerRef = useRef(null);
  const pendingRef = useRef(null);
  const storageKey = DRAFT_KEY_PREFIX + (patientId || 'unknown');

  const readDraft = useCallback(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey));
    } catch {
      localStorage.removeItem(storageKey);
      return null;
    }
  }, [storageKey]);

  // Check for existing draft on mount
  useEffect(() => {
    if (!patientId) return undefined;
    const draft = readDraft();
    if (draft) {
      setDraftData(draft);
      setHasDraft(true);
    }
    // Fenêtre rouverte pendant que la précédente finissait sa copie dans le dossier.
    const refresh = () => setDraftData((current) => current && (readDraft() || current));
    window.addEventListener(DRAFT_LINKED, refresh);
    return () => window.removeEventListener(DRAFT_LINKED, refresh);
  }, [patientId, readDraft]);

  /**
   * Note sur le brouillon du poste ce qui existe déjà dans le dossier. Sans ce lien,
   * le reprendre après une coupure créait une seconde consultation.
   * `inRecord` : tout y est ; la copie du poste peut disparaître avec la session.
   */
  const linkDraft = useCallback((saved, inRecord) => {
    const draft = readDraft();
    // Une autre consultation a pu être commencée entre-temps dans une nouvelle fenêtre.
    if (!draft || (draft.saved?.consultationId && draft.saved.consultationId !== saved.consultationId)) return;
    localStorage.setItem(storageKey, JSON.stringify({ ...draft, saved, inRecord }));
    window.dispatchEvent(new Event(DRAFT_LINKED));
  }, [readDraft, storageKey]);

  // Save draft (debounced)
  const flushDraft = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (!pendingRef.current) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ ...pendingRef.current, _savedAt: Date.now() }));
    } catch (error) {
      // Stockage plein ou indisponible : la saisie en cours reste à l'écran.
      console.warn('Brouillon non enregistré:', error);
    }
    pendingRef.current = null;
  }, [storageKey]);

  const saveDraft = useCallback((data) => {
    pendingRef.current = data;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flushDraft, AUTOSAVE_DELAY_MS);
  }, [flushDraft]);

  // Clear draft (after successful save or explicit discard)
  const clearDraft = useCallback(() => {
    pendingRef.current = null;
    if (timerRef.current) clearTimeout(timerRef.current);
    localStorage.removeItem(storageKey);
    setHasDraft(false);
    setDraftData(null);
  }, [storageKey]);

  // Brouillon repris : la copie du poste reste jusqu'à la prochaine écriture.
  const acceptDraft = useCallback(() => setHasDraft(false), []);

  // Pas d'écriture au démontage : à la déconnexion, elle recréerait un brouillon
  // juste après l'effacement des données du poste. ConsultationWorkflow s'en charge.
  useEffect(() => {
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, []);

  return { hasDraft, draftData, saveDraft, flushDraft, linkDraft, clearDraft, acceptDraft };
}