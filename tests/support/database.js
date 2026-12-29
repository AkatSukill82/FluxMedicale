import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { allows, lockedFields, ruleOf } from './rules.js';

const ENTITIES = new URL('../../base44/entities/', import.meta.url);
const PLATFORM_FIELDS = new Set(['id', 'created_by', 'created_by_id', 'created_date', 'updated_date']);
/** Champs intégrés des utilisateurs, absents du schéma. */
const USER_FIELDS = ['email', 'full_name', 'role'];
const BATCH = 500;

/** Schémas du projet, par nom d'entité. */
export function loadSchemas() {
  return Object.fromEntries(fs.readdirSync(ENTITIES).map((file) => {
    const schema = JSON.parse(fs.readFileSync(fileURLToPath(new URL(file, ENTITIES)), 'utf8'));
    if (schema.name === 'User') USER_FIELDS.forEach((name) => { schema.properties[name] ??= { type: 'string' }; });
    return [schema.name, schema];
  }));
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const read = (record, path) => path.split('.').reduce(
  (value, key) => (Array.isArray(value) ? value.flatMap((item) => item?.[key] ?? []) : value?.[key]), record);

const OPERATORS = {
  $in: (value, list) => list.some((item) => same(value, item)),
  $nin: (value, list) => !list.some((item) => same(value, item)),
  $ne: (value, other) => !same(value, other),
  $gt: (value, other) => value != null && value > other,
  $gte: (value, other) => value != null && value >= other,
  $lt: (value, other) => value != null && value < other,
  $lte: (value, other) => value != null && value <= other,
  $exists: (value, wanted) => (value !== undefined) === wanted,
  $regex: (value, pattern) => new RegExp(pattern, 'i').test(value ?? ''),
  $options: () => true,
};
/** Comme MongoDB : `null` trouve aussi les champs absents, et une liste contient sa valeur. */
const same = (value, wanted) => (Array.isArray(value) && !Array.isArray(wanted) ? value.includes(wanted) : (value ?? null) === (wanted ?? null));

export function matchesQuery(record, query = {}) {
  return Object.entries(query).every(([key, condition]) => {
    if (key === '$or') return condition.some((part) => matchesQuery(record, part));
    if (key === '$and') return condition.every((part) => matchesQuery(record, part));
    const value = read(record, key);
    if (condition === null || typeof condition !== 'object' || Array.isArray(condition)) return same(value, condition);
    return Object.entries(condition).every(([operator, operand]) => {
      if (!OPERATORS[operator]) throw new ApiError(400, `Opérateur inconnu : ${operator}`);
      return OPERATORS[operator](value, operand);
    });
  });
}

/** Ce que Base44 refuserait : champ requis absent, inconnu, de mauvais type ou hors liste. */
function findMistakes(schema, data, isPartial) {
  const missing = isPartial ? [] : (schema.required || []).filter((name) => data[name] == null).map((name) => `requis manquant : ${name}`);
  const wrong = Object.entries(data).flatMap(([name, value]) => {
    const property = schema.properties[name];
    if (PLATFORM_FIELDS.has(name) || (property && value == null)) return [];
    if (!property) return [`champ hors schéma : ${name}`];
    const type = Array.isArray(value) ? 'array' : typeof value;
    const expected = property.type === 'integer' ? 'number' : property.type;
    if (expected && type !== expected) return [`${name} : ${type} au lieu de ${expected}`];
    return property.enum && !property.enum.includes(value) ? [`${name} = « ${value} » hors liste`] : [];
  });
  return [...missing, ...wrong];
}

/**
 * Base en mémoire qui applique les schémas et les règles d'accès du projet.
 *
 * @param {object} options
 * @param {Record<string, object[]>} [options.data]
 * @param {boolean} [options.enforceRules]  faux : tout le monde voit tout
 * @param {string} [options.access]  accès aux dossiers des comptes qui n'en disent rien : ouvert, comme après le
 *   code de vérification. `undefined` : comme le jour de la mise en ligne. Un compte fermé porte `acces_dossiers: ''`
 * @param {(event: string, entity: string, detail?: unknown) => void} [options.onEvent]
 */
export function createDatabase({ data = {}, enforceRules = true, onEvent = () => {}, ...options } = {}) {
  const access = 'access' in options ? options.access : 'ouvert';
  const withAccess = (user) => (user && access && user.acces_dossiers === undefined ? { ...user, acces_dossiers: access } : user);
  const schemas = loadSchemas();
  const tables = Object.fromEntries(Object.keys(schemas).map((name) => [name, structuredClone(data[name] || [])]));
  // Leur séance avec : sans elle, le passage horaire les fermerait.
  if (access) tables.AccessSession.push(...tables.User.filter((u) => u.acces_dossiers === undefined).map((u) => ({ id: `seance-${u.id}`, user_id: u.id, empreinte: '', debut: '2020-01-01T00:00:00.000Z', fin: '2999-01-01T00:00:00.000Z' })));
  tables.User = tables.User.map(withAccess);
  let counter = 0; // cinq chiffres : comme chez Base44, l'ordre des identifiants est celui des créations

  /** Accès d'une personne ; sans personne, l'accès « service » qui ignore les règles. */
  function entity(name, person, isService = false) {
    const user = withAccess(person);
    const schema = schemas[name];
    if (!schema) throw new ApiError(404, `Entité inconnue : ${name}`);
    const isFree = isService || !enforceRules;
    const can = (operation, record) => isFree || allows(ruleOf(schema, operation), record, user);
    const show = (record) => {
      const copy = structuredClone(record);
      if (!isFree) lockedFields(schema, 'read', record, user).forEach((field) => delete copy[field]);
      return copy;
    };
    const refuse = (operation) => {
      onEvent('REFUS', name, operation);
      throw new ApiError(403, `Permission denied: ${operation} ${name}`);
    };
    const check = (values, isPartial) => {
      const mistakes = findMistakes(schema, values, isPartial);
      if (!mistakes.length) return;
      onEvent('ERR', name, mistakes.join(' ; '));
      throw new ApiError(422, `${name} : ${mistakes.join(' ; ')}`);
    };
    const find = (id) => tables[name].find((record) => record.id === id);
    const checkLocks = (record, values) => {
      if (isFree) return;
      const locked = lockedFields(schema, 'update', record, user)
        .filter((field) => field in values && JSON.stringify(values[field] ?? null) !== JSON.stringify(record[field] ?? null));
      if (locked.length) refuse(`update (${locked.join(', ')})`);
    };

    const api = {
      async list(sort = '-created_date', limit = 50, skip = 0) {
        return api.filter({}, sort, limit, skip);
      },
      async filter(query, sort = '-created_date', limit = 50, skip = 0, fields = null) {
        const found = tables[name].filter((record) => can('read', record) && matchesQuery(record, query));
        const key = (sort || '').replace(/^-/, '');
        if (key) {
          if (!schema.properties[key] && !PLATFORM_FIELDS.has(key)) onEvent('WARN', name, `tri hors schéma : ${key}`);
          const direction = sort.startsWith('-') ? -1 : 1;
          found.sort((a, b) => direction * String(a[key] ?? '').localeCompare(String(b[key] ?? '')));
        }
        const chosen = (record) => (fields?.length ? Object.fromEntries(['id', ...fields].filter((field) => field in record).map((field) => [field, record[field]])) : record);
        return found.slice(skip, skip + limit).map(show).map(chosen);
      },
      async get(id) {
        const record = find(id);
        if (!record || !can('read', record)) throw new ApiError(404, `${name} introuvable`);
        return show(record);
      },
      async create(values) {
        check(values, false);
        const now = new Date().toISOString();
        const record = {
          ...structuredClone(values), id: `${name.toLowerCase()}-n${String(++counter).padStart(5, '0')}`, created_date: now, updated_date: now,
          ...(user && { created_by: user.email, created_by_id: user.id }),
        };
        if (!can('create', record)) refuse('create');
        tables[name].unshift(record);
        onEvent('CREATE', name, values);
        return show(record);
      },
      async bulkCreate(list) {
        const created = [];
        for (const values of list) created.push(await api.create(values));
        return created;
      },
      async update(id, values) {
        const record = find(id);
        if (!record) throw new ApiError(404, `${name} introuvable`);
        if (!can('update', record)) refuse('update');
        check(values, true);
        checkLocks(record, values);
        Object.assign(record, structuredClone(values), { updated_date: new Date().toISOString() });
        onEvent('UPDATE', name, values);
        return show(record);
      },
      async updateMany(query, { $set: values }) {
        const chosen = tables[name].filter((record) => matchesQuery(record, query) && can('update', record));
        check(values, true);
        chosen.slice(0, BATCH).forEach((record) => { checkLocks(record, values); Object.assign(record, structuredClone(values)); });
        onEvent('UPDATE_MANY', name, chosen.length);
        return { success: true, updated: Math.min(chosen.length, BATCH), has_more: chosen.length > BATCH };
      },
      async deleteMany(query) {
        const chosen = tables[name].filter((record) => matchesQuery(record, query) && can('delete', record));
        tables[name] = tables[name].filter((record) => !chosen.includes(record));
        onEvent('DELETE_MANY', name, chosen.length);
        return { success: true, deleted: chosen.length };
      },
      async delete(id) {
        const record = find(id);
        if (!record) throw new ApiError(404, `${name} introuvable`);
        if (!can('delete', record)) refuse('delete');
        tables[name] = tables[name].filter((other) => other !== record);
        onEvent('DELETE', name, id);
        return { success: true };
      },
    };
    return api;
  }

  /** `base44.entities` d'une personne, ou du compte « service ». */
  /** `auth.updateMe` : son propre compte, champs réservés exclus. */
  async function updateSelf(user, values) {
    const record = tables.User.find((u) => u.id === user.id);
    const locked = enforceRules ? lockedFields(schemas.User, 'update', record, user).filter((field) => field in values) : [];
    if (locked.length) { onEvent('REFUS', 'User', `update (${locked.join(', ')})`); throw new ApiError(403, 'Permission denied: update User'); }
    return entity('User', null, true).update(user.id, values);
  }

  const entitiesFor = (user, isService) => new Proxy({}, { get: (_, name) => entity(name, user, isService) });
  return { schemas, tables, entity, entitiesFor, updateSelf };
}
