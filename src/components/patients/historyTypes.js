export const FAMILY_MEMBERS = {
  pere: 'Père', mere: 'Mère', frere: 'Frère', soeur: 'Sœur',
  grand_parent_paternel: 'Grand-parent paternel', grand_parent_maternel: 'Grand-parent maternel',
  oncle_tante: 'Oncle/Tante', autre: 'Autre'
};

const GROUPS = [
  ['maladie_chronique', 'Maladies chroniques'], ['chirurgie', 'Opérations'],
  ['maladie_passee', 'Maladies passées'], ['antecedent_familial', 'Famille'],
];

/**
 * Antécédents encore valables, rangés comme un médecin les relit. Les allergies n'y sont pas :
 * elles restent en rouge, en haut du dossier.
 *
 * @returns {{ label: string, items: { title: string, detail: string }[] }[]}
 */
export function groupHistory(records) {
  return GROUPS.map(([type, label]) => {
    const items = new Map();
    for (const record of records) {
      if (record.type !== type || record.is_active === false || record.deleted_at || !record.title) continue;
      const detail = type === 'antecedent_familial' ? FAMILY_MEMBERS[record.family_member] : record.date_onset?.slice(0, 4);
      items.set(`${record.title}|${detail || ''}`, { title: record.title, detail: detail || '' });
    }
    return { label, items: [...items.values()] };
  }).filter(({ items }) => items.length > 0);
}
