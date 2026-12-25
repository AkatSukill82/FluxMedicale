/** Le dossier ouvert propose son assistant : le bouton du haut l'ouvre à la place de celui qui ne lit aucun dossier. */
let open = null;

/** @returns {() => void} à appeler quand le dossier se ferme */
export function offerRecordAssistant(onOpen) {
  open = onOpen;
  return () => { if (open === onOpen) open = null; };
}

/** @returns {boolean} `false` si aucun dossier n'est ouvert */
export function openRecordAssistant() {
  open?.();
  return open !== null;
}
