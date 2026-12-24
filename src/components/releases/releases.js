/** Sortes de changements, dans l'ordre d'affichage. */
export const KINDS = {
  nouveau: { label: 'Nouveau', className: 'bg-green-100 text-green-900' },
  mieux: { label: 'Mieux', className: 'bg-blue-100 text-blue-900' },
  corrige: { label: 'Corrigé', className: 'bg-orange-100 text-orange-900' },
};

/**
 * Lignes livrées avec le code, puis corrections de l'administrateur par-dessus.
 *
 * Chaque correction est rattachée à une seule ligne : ce qu'apporte la version suivante
 * s'affiche toujours, même dans une liste déjà corrigée.
 *
 * @param {string} place
 * @param {{ id: string, text: string }[]} lines
 * @param {object[]} edits  fiches ReleaseEdit, de la plus ancienne à la plus récente
 */
export function applyEdits(place, lines, edits) {
  const here = edits.filter((edit) => edit.place === place);
  const byTarget = new Map(here.filter((edit) => edit.target).map((edit) => [edit.target, edit]));
  const own = lines.map((line) => {
    const edit = byTarget.get(line.id);
    return edit ? { ...line, text: edit.text || line.text, isHidden: edit.hidden === true, editId: edit.id } : line;
  });
  const added = here.filter((edit) => !edit.target && edit.text)
    .map((edit) => ({ id: edit.id, editId: edit.id, kind: edit.kind, text: edit.text, isAdded: true }));
  return [...own, ...added];
}

/** Versions prêtes à afficher. Cacher le titre cache toute la version. */
export function withEdits(versions, edits) {
  return versions.map((version) => {
    const [title] = applyEdits(`titre:${version.number}`, [{ id: 'titre', text: version.title }], edits);
    return { ...version, titleLine: title, isHidden: title.isHidden === true, items: applyEdits(`version:${version.number}`, version.items, edits) };
  });
}

export const contentsWithEdits = (groups, edits) =>
  groups.map((group) => ({ ...group, items: applyEdits(`contenu:${group.id}`, group.items, edits) }));
