import { useContext, useEffect } from 'react';
import { UNSAFE_NavigationContext as NavigationContext } from 'react-router-dom';
import { ask } from '@/components/ask';

/** Demande avant de perdre une saisie. Rend `true` si la personne veut bien partir. */
export const askToLeave = () => ask({
  title: 'Quitter sans enregistrer ?', text: 'Ce que vous venez d’écrire ici sera perdu.', confirm: 'Quitter', cancel: 'Continuer',
});

/**
 * Menu, recherche, lien : quitter la page demande d'abord si une saisie serait perdue.
 * React Router n'offre rien pour cela avec `BrowserRouter` ; on passe donc par son historique.
 *
 * @param {{ current: boolean }} unsaved  vrai tant qu'une saisie n'est pas enregistrée
 */
export function useLeaveGuard(unsaved) {
  const { navigator } = useContext(NavigationContext);
  useEffect(() => {
    const { push } = navigator;
    navigator.push = (...args) => {
      if (!unsaved.current) { push(...args); return; }
      askToLeave().then((canLeave) => {
        if (!canLeave) return;
        unsaved.current = false;
        push(...args);
      });
    };
    const onUnload = (event) => { if (unsaved.current) event.preventDefault(); };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      navigator.push = push;
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [navigator, unsaved]);
}
