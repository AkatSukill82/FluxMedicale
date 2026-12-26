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
  const { createPaper, SOFT, TONES, WIDTH, X } = await import('../../lib/paper.js');
  const { population, yes, hasIndicator } = result;
  const paper = createPaper({
    tone: TONES.mesure, title: plainPdf(analysis.name || 'Analyse des patients'), subtitle: plainPdf(`${author}. ${scopeText}.`),
    date: plainPdf(`Établi le ${format(parseISO(at), 'dd/MM/yyyy')}`), footer: plainPdf('Analyse des patients'),
  });
  const { doc, tone, box, font, split } = paper;

  paper.write(plainPdf(`Patients étudiés : ${analysis.population.length ? describeLines(analysis.population, at) : 'tous les patients actifs'}.`), { gap: 1.5 });
  if (hasIndicator) paper.write(plainPdf(`Parmi eux : ${describeLines(analysis.indicator, at)}.`));
  paper.space(4);
  box(X, paper.y, WIDTH, 16, { fill: tone.pale });
  font(16, 'bold');
  doc.text(plainPdf(headline(yes.length, population.length, hasIndicator)), X + 6, paper.y + 10);
  paper.space(20);

  // Trop peu de patients pour les répartir sans désigner quelqu'un.
  splits.filter(({ groups }) => groups.length > 1 && population.length >= SMALL).forEach(({ label, groups }) => {
    paper.section(plainPdf(label));
    const hiddenOnes = hiddenGroups(groups, hasIndicator);
    groups.forEach((group) => {
      paper.room(7);
      const hidden = hiddenOnes.has(group);
      const share = hasIndicator ? percent(group.count, group.total) : percent(group.total, population.length);
      const name = split(plainPdf(group.name), 52, 10)[0];
      font(10);
      doc.text(name, X, paper.y + 3.6);
      box(X + 56, paper.y + 0.6, 62, 4, { fill: tone.band, radius: 2 });
      if (!hidden && share > 0) box(X + 56, paper.y + 0.6, Math.max(4, 0.62 * share), 4, { fill: tone.ink, radius: 2 });
      font(10, hidden ? 'normal' : 'bold', hidden ? SOFT : undefined);
      doc.text(plainPdf(hidden ? 'non détaillé' : hasIndicator ? `${group.count} sur ${group.total}, ${showPercent(group.count, group.total)}` : `${group.total} patients`), X + 123, paper.y + 3.6);
      paper.space(6.6);
    });
    paper.space(3);
  });

  paper.space(4);
  paper.write(plainPdf(sentence(`l'analyse compte ce qui est encodé dans FluxMed. Un soin fait ailleurs et non encodé n'y figure pas. « Non détaillé » : le chiffre exact, sous ${SMALL} patients, pourrait désigner quelqu'un. Même sans nom, un petit groupe peut rester reconnaissable : partagez ce résumé avec prudence.`)), { size: 9, color: SOFT });
  return paper.finish();
}
