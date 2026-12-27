import { base44 } from '@/api/base44Client';

const PAGE_SIZE = 1000;

/**
 * Lit tous les enregistrements d'une recherche, page par page. `complete` est
 * faux si la lecture s'est arrêtée avant la fin : la liste se présente alors
 * comme incomplète, jamais comme entière.
 */
export async function fetchAll(entityName, query, sort = 'created_date', fields = undefined) {
  const byId = new Map();
  for (let skip = 0; ; skip += PAGE_SIZE) {
    const page = await base44.entities[entityName].filter(query, sort, PAGE_SIZE, skip, fields);
    const before = byId.size;
    page.forEach((record) => byId.set(record.id, record));
    if (page.length < PAGE_SIZE) return { records: [...byId.values()], complete: true };
    if (byId.size === before) return { records: [...byId.values()], complete: false };
  }
}
