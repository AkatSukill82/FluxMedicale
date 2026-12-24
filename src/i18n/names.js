import { keepAsWritten } from './translate.js';

/** Noms et prénoms d'une fiche de patient ou d'un compte. */
const namesIn = (record) => [
  record?.full_name,
  ...(Array.isArray(record?.name) ? record.name : []).flatMap((name) => [name?.family, name?.text, ...(name?.given || [])]),
];

/**
 * Un patient peut s'appeler « Noir » ou « Page » : dès qu'un nom est lu, il ne se traduit plus,
 * sur aucun écran.
 */
export function keepNames(client) {
  const { entities } = client;
  const watch = (read) => async (...args) => {
    const result = await read(...args);
    keepAsWritten([result].flat().flatMap(namesIn));
    return result;
  };
  client.entities = new Proxy(entities, {
    get(target, entityName) {
      const entity = target[entityName];
      if (entityName !== 'Patient' && entityName !== 'User') return entity;
      const reads = ['list', 'filter', 'get'].map((method) => [method, watch((...args) => entity[method](...args))]);
      return { ...entity, ...Object.fromEntries(reads) };
    },
  });
  return client;
}
