import { findSpecialty } from '../../data/specialites.js';

/** Catégories de modèles qui portent un autre nom que la spécialité. */
const CATEGORY_OF = { 'Endocrino-diabétologie': 'Endocrinologie', 'Psychiatrie infanto-juvénile': 'Psychiatrie', Neuropédiatrie: 'Pédiatrie' };

/** Catégorie des modèles de ce médecin, ou undefined si sa spécialité n'est pas connue. */
export const categoryOf = (specialty) => CATEGORY_OF[specialty] || findSpecialty(specialty)?.label;

/** Les catégories dans leur ordre habituel, celle du médecin en premier. */
export const ownFirst = (categories, specialty) => {
  const own = categoryOf(specialty);
  return [...categories].sort((a, b) => (b === own) - (a === own));
};
