import { useState, useEffect, useCallback, useRef } from 'react';

const DRAFT_KEY_PREFIX = 'consultation_draft_';
const AUTOSAVE_DELAY_MS = 2000;

/**
 * Hook to auto-save and recover consultation drafts from localStorage.
 * Key is scoped per patient so drafts don't collide.
 */
export default function useConsultationDraft(patientId) {
  const [hasDraft, setHasDraft] = useState(false);
  const [draftData, setDraftData] = useState(null);
  const timerRef = useRef(null);
  const pendingRef = useRef(null);
  const storageKey = DRAFT_KEY_PREFIX + (patientId || 'unknown');

  // Check for existing draft on mount
  useEffect(() => {
    if (!patientId) return;
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        // Only offer recovery if draft is less than 24h old
        const age = Date.now() - (parsed._savedAt || 0);
        if (age < 24 * 60 * 60 * 1000) {
          setDraftData(parsed);
          setHasDraft(true);
        } else {
          localStorage.removeItem(storageKey);
        }
      } catch {
        localStorage.removeItem(storageKey);
      }
    }
  }, [patientId, storageKey]);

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

  // Dismiss recovery without clearing — user chose to start fresh
  const dismissDraft = useCallback(() => {
    localStorage.removeItem(storageKey);
    setHasDraft(false);
    setDraftData(null);
  }, [storageKey]);

  // Pas d'écriture au démontage : à la déconnexion, elle recréerait un brouillon
  // juste après l'effacement des données du poste. handleClose s'en charge.
  useEffect(() => {
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, []);

  return { hasDraft, draftData, saveDraft, flushDraft, clearDraft, dismissDraft };
}