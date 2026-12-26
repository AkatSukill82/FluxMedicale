import { jsPDF } from 'jspdf';
import drawTable from 'jspdf-autotable';
import { isTranslating, tr } from '../i18n/translate.js';

/**
 * jsPDF et ses tableaux. Un document suit la langue de l'interface, comme l'écran : importer d'ici, pas de `jspdf`.
 * `doc.isVerbatim` : le document traduit lui-même ses libellés (voir paper.js), et rien de ce que le médecin a écrit.
 */
if (isTranslating()) {
  const translate = (text) => (Array.isArray(text) ? text.map(tr) : tr(text));
  jsPDF.API.events.push(['initialized', function translateTexts() {
    // La largeur se mesure sur le texte traduit : les lignes restent bien coupées.
    for (const name of ['text', 'splitTextToSize', 'getTextWidth']) {
      const original = this[name];
      this[name] = (text, ...rest) => original.call(this, this.isVerbatim ? text : translate(text), ...rest);
    }
  }]);
}

export const autoTable = (doc, options) => drawTable(doc, {
  ...options,
  didParseCell: (data) => {
    if (!doc.isVerbatim) data.cell.text = data.cell.text.map(tr);
    options.didParseCell?.(data);
  },
});

export { jsPDF };
