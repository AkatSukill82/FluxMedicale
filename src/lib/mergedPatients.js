/** Réuni avec un autre dossier du même patient : archivé, absent de toutes les listes (base44/shared/patientMerge.ts). */
const NOT_MERGED = { fusionne_dans: { $in: [null, ''] } };

/** Demandé par son identifiant, un dossier archivé répond encore : un ancien lien mène alors au dossier gardé. */
const isPrecise = (query) => !!query && ('id' in query || 'fusionne_dans' in query);

/** Retire ces dossiers de chaque liste et de chaque recherche de patients : aucun écran n'a à y penser. */
export function hideMergedPatients(client) {
  const { entities } = client;
  client.entities = new Proxy(entities, {
    get(target, name) {
      const entity = target[name];
      if (name !== 'Patient') return entity;
      return {
        ...entity,
        list: (...options) => entity.filter(NOT_MERGED, ...options),
        /** Un écran resté ouvert n'écrit pas dans un dossier archivé : personne n'y verrait l'allergie ajoutée. */
        update: async (id, values) => {
          const [patient] = await entity.filter({ id }, undefined, 1, 0, ['id', 'fusionne_dans']);
          if (patient?.fusionne_dans) throw new Error('Ce dossier a été réuni avec un autre. Rechargez la page pour ouvrir le bon.');
          return entity.update(id, values);
        },
        filter: (query, ...options) => entity.filter(isPrecise(query) ? query : { $and: [query || {}, NOT_MERGED] }, ...options),
      };
    },
  });
  return client;
}
