// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const MAX_LENGTH = 80;

/** Le nom que la personne a écrit dans Paramètres. Celui de son compte vient de sa connexion : c'est parfois un pseudo, que l'app ne peut pas corriger. */
const chosenName = (person?: Row | null): string => String(person?.nom_affiche || '').replace(/[\s\p{C}]+/gu, ' ').trim().slice(0, MAX_LENGTH);

/** Comment appeler cette personne : le nom choisi, sinon celui du compte, sinon son adresse. */
export const nameOf = (person?: Row | null): string => chosenName(person) || person?.full_name || person?.email || '';

/** Le même compte, avec le nom choisi à la place de celui de la connexion. */
export const withChosenName = <T extends Row | null>(person: T): T => (chosenName(person) ? { ...person, full_name: chosenName(person) } : person);
