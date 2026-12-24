import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';

let queue = [];
let lastId = 0;
/** Une question grave ne se confirme pas avec le second clic donné à la précédente. */
const DANGER_DELAY_MS = 500;
const listeners = new Set();
const change = (next) => {
  queue = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/**
 * Pose une question et attend la réponse, à la place des fenêtres du navigateur.
 *
 * @param {object} question
 * @param {string} question.title       la question, courte
 * @param {React.ReactNode} [question.text]  ce que ça change
 * @param {string[]} [question.items]   points à relire avant de répondre
 * @param {string} [question.confirm]   le verbe de l'action : « Supprimer », « Lire la carte »
 * @param {string} [question.cancel]
 * @param {boolean} [question.danger]   action qui ne se rattrape pas : la touche Entrée annule
 * @returns {Promise<boolean>}
 */
export const ask = (question) => new Promise((resolve) => {
  change([...queue, { ...question, id: ++lastId, resolve }]);
});

const answer = (question, value) => {
  if (queue[0] !== question) return;
  change(queue.slice(1));
  question.resolve(value);
};

/** Affiche la question en cours. Placée une seule fois, à la racine de l'application. */
export default function AskDialog() {
  const question = useSyncExternalStore(subscribe, () => queue[0] || null);
  // Le texte reste en place pendant que la fenêtre se ferme.
  const [shown, setShown] = useState(question);
  if (question && question !== shown) setShown(question);
  const confirmButton = useRef(null);
  const cancelButton = useRef(null);
  const [readyId, setReadyId] = useState(null);

  useEffect(() => {
    if (!question?.danger) return undefined;
    const timer = setTimeout(() => setReadyId(question.id), DANGER_DELAY_MS);
    return () => clearTimeout(timer);
  }, [question]);

  // Revenir en arrière pendant la question, c'est ne pas répondre.
  useEffect(() => {
    if (!question) return undefined;
    const cancel = () => answer(question, false);
    window.addEventListener('popstate', cancel);
    return () => window.removeEventListener('popstate', cancel);
  }, [question]);

  const { id, title, text, items, confirm = 'Continuer', cancel = 'Annuler', danger } = shown || {};
  return (
    <AlertDialog open={!!question} onOpenChange={(open) => !open && answer(question, false)}>
      <AlertDialogContent
        // Une fenêtre neuve par question : le bouton de la précédente ne garde pas le focus.
        key={id}
        className="max-w-md"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (danger ? cancelButton : confirmButton).current?.focus();
        }}
        // La touche Entrée encore enfoncée après un formulaire ne répond pas à la question.
        onKeyDown={(event) => { if (event.repeat && event.key === 'Enter') event.preventDefault(); }}
        {...(!text && !items && { 'aria-describedby': undefined })}
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="text-balance">{title}</AlertDialogTitle>
          {text && <AlertDialogDescription className="whitespace-pre-line text-base">{text}</AlertDialogDescription>}
        </AlertDialogHeader>
        {items && (
          <ul className="list-disc space-y-1.5 pl-5">
            {items.map((item) => <li key={item}>{item}</li>)}
          </ul>
        )}
        <AlertDialogFooter>
          <Button ref={cancelButton} variant="outline" onClick={() => answer(question, false)}>{cancel}</Button>
          <Button
            ref={confirmButton}
            variant={danger ? 'destructive' : 'default'}
            disabled={danger && readyId !== id}
            onClick={() => answer(question, true)}
          >
            {confirm}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
