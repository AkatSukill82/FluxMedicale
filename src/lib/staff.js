/**
 * Les métiers du cabinet, côté navigateur. Même liste que base44/shared/staff.ts ; tests/unit/staff.test.js le vérifie.
 * Un compte sans `fonction` date d'avant ces métiers : c'est une secrétaire médicale.
 */
export const POSTS = {
  admin: { role: 'admin', fonction: '' },
  editor: { role: 'editor', fonction: '' },
  infirmier: { role: 'user', fonction: 'infirmier' },
  secretaire_medicale: { role: 'user', fonction: 'secretaire_medicale' },
  secretaire: { role: 'user', fonction: 'secretaire' },
};

export const postOf = (user) => (['admin', 'editor'].includes(user?.role) ? user.role : POSTS[user?.fonction] ? user.fonction : 'secretaire_medicale');

export const isDoctorAccount = (user) => ['admin', 'editor'].includes(user?.role);
export const isNurse = (user) => !!user && postOf(user) === 'infirmier';
/** Peut recevoir l'autorisation d'un médecin de facturer en son nom. */
export const mayBill = (user) => !!user && postOf(user) === 'secretaire_medicale';
/** A son propre agenda : médecins et infirmières. */
export const hasAgenda = (user) => isDoctorAccount(user) || isNurse(user);
