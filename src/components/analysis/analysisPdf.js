import { format, parseISO } from 'date-fns';
import { plainPdf } from '../measures/measurePdf.js';
import { describeLines, percent, sentence, showPercent } from './criteria.js';

/** En dessous de ce nombre, une ligne pourrait désigner quelqu'un : le chiffre exact n'est pas imprimé. */
const SMALL = 5;
const isSmall = (count) => count > 0 && count < SMALL;

/**
 * Groupes dont le chiffre est caché : trop petits, ou seul groupe caché dont le chiffre se
 * retrouverait en soustrayant les autres du total. Dans ce cas, le plus petit des autres l'est aussi.
 */
export function hiddenGroups(groups, hasIndicator) {
  const hidden = new Set(groups.filter(({ count, total }) => (hasIndicator ? isSmall(count) || isSmall(total - count) : isSmall(total))));
  if (hidden.size === 1 && groups.length > 1) hidden.add(groups.filter((g) => !hidden.has(g)).sort((a, b) => a.total - b.total)[0]);
  return hidden;
}

/** Chiffre principal. Sous 5 patients, d'un côté ou de l'autre, il pourrait désigner quelqu'un. */
export function headline(yes, total, hasIndicator) {
  if (total < SMALL) return total ? `Moins de ${SMALL} patients` : 'Aucun patient';
  if (!hasIndicator) return `${total} patients`;
  if (isSmall(yes)) return `Moins de ${SMALL} sur ${total} patients`;
  if (isSmall(total - yes)) return `Plus de ${total - SMALL} sur ${total} patients`;
  return `${yes} sur ${total} patients, ${showPercent(yes, total)}`;
}

/** Résumé d'une analyse, sans aucun nom : pour un rapport d'activité ou une réunion d'équipe. */
export async function analysisPdf({ analysis, result, splits, author, scopeText, at }) {
  const { jsPDF } = await import('@/lib/pdf');
  const doc = new jsPDF();
  const [left, right, bottom] = [18, 192, 278];
  let y = 22;
  const write = (text, { size = 11, bold = false, gap = 5.5, color = 0 } = {}) => {
    doc.setFontSize(size).setFont('helvetica', bold ? 'bold' : 'normal');
    doc.splitTextToSize(plainPdf(text), right - left).forEach((line) => {
      if (y > bottom) { doc.addPage(); y = 20; }
      doc.setFontSize(size).setFont('helvetica', bold ? 'bold' : 'normal').setTextColor(color).text(line, left, y);
      y += gap;
    });
  };
  const { population, yes, hasIndicator } = result;

  write(analysis.name || 'Analyse des patients', { size: 17, bold: true, gap: 8 });
  write(`${author}. ${scopeText}. Établi le ${format(parseISO(at), 'dd/MM/yyyy')}.`, { size: 10, color: 90 });
  y += 5;
  write(`Patients étudiés : ${analysis.population.length ? describeLines(analysis.population, at) : 'tous les patients actifs'}.`);
  if (hasIndicator) write(`Parmi eux : ${describeLines(analysis.indicator, at)}.`);
  y += 6;
  write(headline(yes.length, population.length, hasIndicator), { size: 15, bold: true, gap: 8 });

  // Trop peu de patients pour les répartir sans désigner quelqu'un.
  splits.filter(({ groups }) => groups.length > 1 && population.length >= SMALL).forEach(({ label, groups }) => {
    y += 5;
    if (y + 14 > bottom) { doc.addPage(); y = 20; }
    write(label, { bold: true, gap: 6.5 });
    const hiddenOnes = hiddenGroups(groups, hasIndicator);
    groups.forEach((group) => {
      if (y > bottom) { doc.addPage(); y = 20; }
      doc.setFontSize(10).setFont('helvetica', 'normal').setTextColor(0);
      doc.text(doc.splitTextToSize(plainPdf(group.name), 52)[0], left, y);
      const hidden = hiddenOnes.has(group);
      doc.setFillColor(233, 230, 239).rect(left + 56, y - 3, 60, 3.4, 'F');
      const share = hasIndicator ? percent(group.count, group.total) : percent(group.total, population.length);
      if (!hidden) doc.setFillColor(45, 35, 66).rect(left + 56, y - 3, Math.max(0.01, 0.6 * share), 3.4, 'F');
      doc.text(plainPdf(hidden ? 'non détaillé' : hasIndicator ? `${group.count} sur ${group.total}, ${showPercent(group.count, group.total)}` : `${group.total} patients`), left + 121, y);
      y += 6;
    });
  });

  y += 6;
  write(sentence(`l'analyse compte ce qui est encodé dans FluxMed. Un soin fait ailleurs et non encodé n'y figure pas. « Non détaillé » : le chiffre exact, sous ${SMALL} patients, pourrait désigner quelqu'un. Même sans nom, un petit groupe peut rester reconnaissable : partagez ce résumé avec prudence.`), { size: 9, gap: 4.5, color: 90 });
  return doc;
}
