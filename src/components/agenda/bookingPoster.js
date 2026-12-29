import { escapeHtml } from '../../lib/escapeHtml.js';
import { TEXTS } from '../../rendezvous/texts.js';

/**
 * Affiche pour la salle d'attente ou la porte, dans les trois langues du patient.
 *
 * @param {{ address: string, image: string, medecin: string, cabinet: string }} poster  `image` : QR code en « data: »
 */
export const posterHtml = ({ address, image, medecin, cabinet }) => `<!doctype html>
<html lang="fr" translate="no"><head><meta charset="utf-8"><title>FluxMed</title><style>
  /* Sans marge, le navigateur n'ajoute ni la date ni l'adresse du site. */
  @page { size: A4; margin: 0; }
  body { margin: 0; padding: 18mm; font-family: system-ui, sans-serif; text-align: center; color: #111; }
  h1 { margin: 0; font-size: 34pt; line-height: 1.15; }
  h2 { margin: 3mm 0 0; font-size: 19pt; font-weight: 500; }
  img { width: 95mm; height: 95mm; margin: 10mm 0 6mm; }
  p { margin: 2mm 0; font-size: 16pt; }
  .address { font-size: 13pt; overflow-wrap: anywhere; }
</style></head><body>
<h1>${escapeHtml(TEXTS.fr.poster)}</h1>
${['nl', 'en'].map((language) => `<h2 lang="${language}">${escapeHtml(TEXTS[language].poster)}</h2>`).join('\n')}
<img src="${escapeHtml(image)}" alt="">
${[medecin, cabinet].filter(Boolean).map((name) => `<p><strong>${escapeHtml(name)}</strong></p>`).join('\n')}
<p class="address">${escapeHtml(address)}</p>
</body></html>`;
