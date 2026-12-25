/** Lire et écrire beaucoup de fiches sans dépasser les limites de Base44. */
// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const PAGE = 5000;

export const batches = <T,>(list: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** Toutes les fiches trouvées, page par page. */
export async function findAll(entity: Row, query: Row): Promise<Row[]> {
  const found: Row[] = [];
  for (;;) {
    const page = await entity.filter(query, 'created_date', PAGE, found.length);
    found.push(...page);
    if (page.length < PAGE) return found;
  }
}

/** Fiches dont ce champ a une de ces valeurs. */
export async function findAmong(entity: Row, field: string, values: string[], query: Row = {}): Promise<Row[]> {
  const found: Row[] = [];
  for (const batch of batches([...new Set(values)], 200)) found.push(...await findAll(entity, { $and: [query, { [field]: { $in: batch } }] }));
  return found;
}

/** La même mise à jour pour toutes les fiches trouvées. La requête ne doit plus les trouver une fois changées. */
export async function updateAll(entity: Row, query: Row, values: Row): Promise<void> {
  for (;;) {
    const { updated, has_more: more } = await entity.updateMany(query, { $set: values });
    if (!more || !updated) return;
  }
}
