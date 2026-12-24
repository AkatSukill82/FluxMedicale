import { translateHtml } from '@/i18n/translate';

/**
 * Imprime un document HTML complet depuis un cadre masqué.
 *
 * `window.open` appelé après un enregistrement asynchrone est bloqué par les
 * navigateurs (ce n'est plus un clic de l'utilisateur) : le reçu ne s'imprimait
 * donc pas. Un cadre dans la page n'est pas soumis à ce blocage.
 *
 * Les valeurs insérées dans `html` doivent être passées par escapeHtml.
 */
export function printHtml(html) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';

  const remove = () => frame.remove();

  frame.onload = () => {
    const view = frame.contentWindow;
    if (!view) return;
    view.addEventListener('afterprint', () => setTimeout(remove, 0));
    view.focus();
    view.print();
    // Filet de sécurité pour les navigateurs sans événement afterprint.
    setTimeout(remove, 5 * 60_000);
  };

  frame.srcdoc = translateHtml(html);
  document.body.appendChild(frame);
}
