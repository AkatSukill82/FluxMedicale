import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { plainError } from '@/lib/plainError';
import { withPictures } from '@/lib/paperPictures';
import { isMember } from '@/lib/practice';
import { keepRecord, newAttempt } from '../consultation/keepRecord';
import { doctorName } from './macros';

const DELAY = 1200;
const EMPTY = [];
const read = (values) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, typeof value === 'function' ? value() : value]));

/** Lettres et modèles de la personne, et ceux que ses collègues partagent. */
export function useLetterList() {
  return useQuery({
    queryKey: ['letters'],
    queryFn: () => base44.entities.Letter.list('-updated_date', 200, 0, ['id', 'title', 'is_shared', 'created_by', 'created_by_id', 'updated_date']),
  });
}

/** Médecins au nom de qui on peut écrire, avec leur en-tête et leur compte. */
export function useSenders(user) {
  const shared = isMember(user);
  const isDoctor = ['admin', 'editor'].includes(user?.role);
  const query = useQuery({
    queryKey: ['letterheads', user?.cabinet_id],
    queryFn: async () => (await base44.functions.invoke('cabinet', { action: 'letterheads' })).data.doctors,
    enabled: shared,
    staleTime: 5 * 60_000,
  });
  const doctors = useMemo(() => {
    const others = (query.data || EMPTY).filter((d) => d.id !== user?.id);
    const all = isDoctor ? [user, ...others] : others;
    return [...all].sort((a, b) => (b.id === user?.id) - (a.id === user?.id) || doctorName(a).localeCompare(doctorName(b)));
  }, [query.data, user, isDoctor]);
  return { doctors, isLoading: shared && query.isLoading, isError: query.isError };
}

/** Ce médecin avec son logo et sa signature, pour l'aperçu. Avant d'imprimer, ils sont relus. */
export function useWithPictures(doctor) {
  const { data } = useQuery({
    queryKey: ['paperPictures', doctor?.id, doctor?.logo_papiers], queryFn: () => withPictures(doctor), enabled: !!doctor, staleTime: 5 * 60_000,
  });
  return useMemo(() => (doctor && data ? { ...doctor, logo: data.logo, signature: data.signature } : doctor), [doctor, data]);
}

/**
 * Enregistre la lettre pendant qu'on l'écrit, une écriture à la fois.
 *
 * `entity` : Letter, ou Document pour la lettre d'un patient. Rien n'est créé tant que rien n'est écrit.
 *
 * `base` : ce qui s'ajoute à la création. Une valeur peut être une fonction, lue au moment d'écrire.
 *
 * @returns {{ status, error, change, flush, getId }} `status` : 'idle', 'dirty', 'saving', 'saved',
 *   'error', ou 'conflict' si la lettre a été changée ailleurs entre-temps
 */
export function useAutosave({ entity, record, base, onCreated }) {
  const queryClient = useQueryClient();
  const attempt = useRef(newAttempt()).current;
  const known = useRef({ id: record?.id || null, version: record?.updated_date || null });
  const pending = useRef(null);
  const running = useRef(null);
  const timer = useRef(0);
  const [state, setState] = useState({ status: 'idle', error: '' });
  const latest = useRef(null);
  latest.current = { onCreated, base };

  const save = useCallback(async ({ force = false } = {}) => {
    clearTimeout(timer.current);
    if (running.current) await running.current;
    if (!pending.current) return true;
    const values = pending.current;
    pending.current = null;
    const run = async () => {
      setState({ status: 'saving', error: '' });
      try {
        const { id, version } = known.current;
        if (!id) {
          const saved = await keepRecord(base44.entities[entity], attempt.records, 'letter', { ...latest.current.base, ...read(values) }, { ref: attempt.ref });
          known.current = { id: saved.id, version: null };
          latest.current.onCreated?.(saved.id);
        } else {
          const [now] = await base44.entities[entity].filter({ id }, undefined, 1, 0, ['id', 'updated_date']);
          if (!now) throw new Error("Cette lettre n'existe plus. Copiez votre texte avant de fermer.");
          if (!force && version && now.updated_date !== version) {
            pending.current = { ...values, ...pending.current };
            setState({ status: 'conflict', error: '' });
            return false;
          }
          const saved = await base44.entities[entity].update(id, read(values));
          known.current = { id, version: saved?.updated_date || null };
        }
        setState({ status: pending.current ? 'dirty' : 'saved', error: '' });
        queryClient.invalidateQueries({ queryKey: [entity === 'Letter' ? 'letters' : 'documents'] });
        return true;
      } catch (error) {
        pending.current = { ...values, ...pending.current };
        setState({ status: 'error', error: plainError(error) });
        return false;
      }
    };
    running.current = run();
    const isDone = await running.current;
    running.current = null;
    // Écrit pendant l'enregistrement : la suite part aussitôt.
    return isDone && pending.current ? save() : isDone;
  }, [entity, attempt, queryClient]);

  const change = useCallback((values) => {
    pending.current = { ...pending.current, ...values };
    setState((now) => (['conflict', 'saving'].includes(now.status) ? now : { status: 'dirty', error: '' }));
    clearTimeout(timer.current);
    timer.current = setTimeout(save, DELAY);
  }, [save]);

  // Page quittée ou tablette mise en veille : ce qui est écrit part tout de suite.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') save(); };
    const onLeave = (event) => { if (pending.current || running.current) event.preventDefault(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('beforeunload', onLeave);
      save();
    };
  }, [save]);

  return { ...state, change, flush: save, getId: () => known.current.id };
}

/** Macros créées par la personne, gardées dans son compte. */
export function useMyMacros(user) {
  const queryClient = useQueryClient();
  const save = async (change) => {
    const macros = change((await base44.auth.me()).mes_macros || EMPTY);
    await base44.auth.updateMe({ mes_macros: macros });
    queryClient.setQueryData(['currentUser'], (now) => now && { ...now, mes_macros: macros });
  };
  return { own: user?.mes_macros || EMPTY, save };
}
