import { toast } from 'sonner';
import { keyText } from '@/i18n/start';
import { plainError } from './plainError';

/** Le temps de lire la phrase, de voir l'erreur et d'atteindre le bouton. */
const DELAY = 8000;

/**
 * Dit que c'est fait et laisse revenir en arrière pendant quelques secondes.
 *
 * @param {string} message
 * @param {() => Promise<unknown>} undo  remet comme avant
 * @param {string} [label]  « Annuler » se comprend mal après une annulation : on propose alors de remettre
 */
export function doneWithUndo(message, undo, label = keyText('common.undo')) {
  toast.success(message, {
    duration: DELAY,
    action: {
      label,
      onClick: async () => {
        try {
          await undo();
          toast.success("C'est remis comme avant");
        } catch (error) {
          toast.error("L'annulation n'a pas marché", { description: plainError(error) });
        }
      },
    },
  });
}
