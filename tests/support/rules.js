/**
 * Règles d'accès Base44 (`rls`), évaluées comme le décrit leur documentation.
 *
 * À retenir : un champ vide de l'utilisateur devient `null` dans `{{user.data.x}}`, et `null`
 * est égal au champ vide d'une fiche. Une règle qui l'oublie ouvre toutes ces fiches.
 */

const RECORD_FIELDS = new Set(['id', 'created_by', 'created_by_id', 'created_date', 'updated_date']);

const orNull = (value) => (value === undefined ? null : value);

/** Champ de l'utilisateur désigné par « role », « id » ou « data.x ». */
const userField = (user, path) => orNull(user?.[path.replace(/^data\./, '')]);

/** Champ de la fiche ; un nom mal écrit est une erreur, pas un accès refusé en silence. */
function recordField(record, path) {
  if (path.startsWith('data.')) return orNull(record[path.slice(5)]);
  if (RECORD_FIELDS.has(path)) return orNull(record[path]);
  throw new Error(`Champ inconnu dans une règle : ${path}`);
}

function fill(value, user) {
  if (Array.isArray(value)) return value.map((item) => fill(item, user));
  const path = typeof value === 'string' && value.match(/^\{\{user\.([\w.]+)\}\}$/)?.[1];
  return path ? userField(user, path) : value;
}

function matches(actual, condition, user) {
  if (condition && typeof condition === 'object' && !Array.isArray(condition)) {
    return Object.entries(condition).every(([operator, operand]) => {
      const expected = fill(operand, user);
      const isIn = () => (Array.isArray(actual) ? actual.some((item) => expected.includes(item)) : expected.includes(actual));
      if (operator === '$in') return isIn();
      if (operator === '$nin') return !isIn();
      if (operator === '$ne') return actual !== expected;
      throw new Error(`Opérateur non pris en charge dans une règle : ${operator}`);
    });
  }
  const expected = fill(condition, user);
  return Array.isArray(actual) ? actual.includes(expected) : actual === expected;
}

/** Cette règle laisse-t-elle `user` agir sur `record` ? Une règle absente laisse tout passer. */
export function allows(rule, record, user) {
  if (rule === undefined || rule === true) return true;
  if (rule === false || !user) return false;
  const keys = Object.keys(rule);
  if (keys.some((key) => ['$or', '$and', 'user_condition'].includes(key)) && keys.length > 1) {
    throw new Error(`« ${keys.join(', ')} » : $or, $and et user_condition doivent être seuls dans leur objet`);
  }
  return Object.entries(rule).every(([key, condition]) => {
    if (key === '$or') return condition.some((part) => allows(part, record, user));
    if (key === '$and') return condition.every((part) => allows(part, record, user));
    if (key === 'user_condition') return Object.entries(condition).every(([path, wanted]) => matches(userField(user, path), wanted, user));
    return matches(recordField(record, key), condition, user);
  });
}

export const ruleOf = (schema, operation) => schema.rls?.[operation];

/** Champs que cette personne ne peut pas lire, ou pas changer. */
export const lockedFields = (schema, operation, record, user) => Object.entries(schema.properties || {})
  .filter(([, property]) => property.rls && operation in property.rls && !allows(property.rls[operation], record, user))
  .map(([name]) => name);
