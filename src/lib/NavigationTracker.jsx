import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { frameContext } from '@/lib/app-params';

export default function NavigationTracker() {
    const location = useLocation();
    // L'éditeur Base44 suit la page affichée. L'adresse peut contenir
    // l'identifiant d'un patient : elle n'est transmise à personne d'autre, et
    // sans ses paramètres. Les pages ouvertes par chacun ne sont pas notées.
    useEffect(() => {
        if (frameContext !== 'editeur') return;
        window.parent.postMessage({
            type: "app_changed_url",
            url: window.location.origin + location.pathname
        }, window.location.ancestorOrigins?.[0] || new URL(document.referrer).origin);
    }, [location]);

    return null;
}