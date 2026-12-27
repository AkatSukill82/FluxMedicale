import { base44 } from '@/api/base44Client';

const PAGE = 1000;

/** Lit toutes les fiches, page par page : un compte incomplet serait un compte faux. */
export async function readAll(entity, fields) {
  const byId = new Map();
  for (let skip = 0; ; skip += PAGE) {
    const page = await base44.entities[entity].list('created_date', PAGE, skip, fields);
    const before = byId.size;
    page.forEach((record) => byId.set(record.id, record));
    if (page.length < PAGE) return [...byId.values()];
    if (byId.size === before) throw new Error('Lecture incomplète');
  }
}
