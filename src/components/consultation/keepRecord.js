/** Un formulaire qui s'ouvre : ses essais successifs portent la même référence. */
export const newAttempt = () => ({ ref: crypto.randomUUID(), records: {} });

/**
 * Une opération dont la référence se recalcule, comme « telle échéance de telle facture ».
 * Ce qu'un essai précédent a créé, même sur un autre appareil, est cherché avant de créer.
 */
export const sameAttempt = (ref, name) => ({ ref, records: { [name]: {} } });

/**
 * Enregistre `values` une seule fois, même si l'opération est relancée après une panne :
 * créé au premier essai, corrigé aux suivants s'il a changé, retiré s'il n'a plus lieu d'être.
 *
 * Une création peut aboutir sans que sa réponse arrive. `ref` part avec l'enregistrement :
 * au nouvel essai, il est retrouvé par elle au lieu d'être créé en double.
 *
 * @param {object} entity    entité Base44, avec un champ creation_ref
 * @param {object} done      ce qui existe déjà, { [nom]: { id, key } }, complété sur place ; sans
 *                           `id`, une création a été tentée et son résultat est inconnu
 * @param {string} name      nom de l'enregistrement dans `done`
 * @param {object|null} values  null : l'enregistrement n'a plus lieu d'être
 * @param {string} options.ref  référence unique et stable d'un essai à l'autre
 * @param {object} [options.cancelled]  à écrire à la place d'une suppression, quand l'entité ne se supprime pas
 * @param {() => void} [options.onChange]  prévenu à chaque changement de `done`
 */
export async function keepRecord(entity, done, name, values, { ref, cancelled, onChange }) {
  const set = (slot) => {
    if (slot) done[name] = slot;
    else delete done[name];
    onChange?.();
  };

  if (done[name] && !done[name].id) {
    const [found] = await entity.filter({ creation_ref: ref });
    set(found && { id: found.id });
  }
  const existing = done[name];
  if (!values) {
    if (existing) {
      if (cancelled) await entity.update(existing.id, cancelled);
      else await entity.delete(existing.id);
      set(null);
    }
    return null;
  }
  const key = JSON.stringify(values);
  if (!existing) {
    set({});
    set({ id: (await entity.create({ ...values, creation_ref: ref })).id, key });
  } else if (existing.key !== key) {
    await entity.update(existing.id, values);
    set({ ...existing, key });
  }
  return { ...values, id: done[name].id };
}
