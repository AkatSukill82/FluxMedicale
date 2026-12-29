const TITLE = /^(dr\b\.?|docteur\b|dokter\b)\s*/i;

/** Le nom choisi dans Paramètres remplace celui du compte de connexion, que l'app ne peut pas corriger. Le serveur fait pareil : base44/shared/names.ts. */
export const withChosenName = (user) => (user?.nom_affiche ? { ...user, full_name: user.nom_affiche } : user);

/** Sans titre : l'app ajoute « Dr » elle-même, là où il le faut. */
export const cleanName = (name) => String(name || '').replace(/\s+/g, ' ').trim().replace(TITLE, '');

/** « marie.durand84 » ou « mdurand » : un nom de connexion, que personne ne doit lire sur une ordonnance. */
export const isLoginName = (user) => !user?.nom_affiche && !/\S\s+\S/.test(cleanName(user?.full_name));

/** Le nom d'un médecin, écrit pareil sur tous les papiers : « Dr Claire Fontaine ». Le secrétariat n'a pas de titre. */
export function paperName(person) {
  const name = cleanName(person?.full_name);
  return !name || name.includes('@') || person.role === 'user' ? name : `Dr ${name}`;
}

const PLACE = /cabinet|maison|cent(re|er|rum)|groupe|groep|praktijk|practice|clini|hôpital|hopital|ziekenhuis|asbl|vzw|\d/i;
const PARTICLE = /^(de|du|des|le|la|van|von|der|den|ter|ten|d['’].*)$/;
/** Un médecin noté à la main dans une fiche. « Claire Fontaine » devient « Dr Claire Fontaine » ; un cabinet garde son nom. */
export function physicianName(written) {
  const name = String(written || '').replace(/\s+/g, ' ').trim();
  const words = name.split(' ');
  const isPerson = words.length > 1 && !TITLE.test(name) && !/^pr(of\w*)?\.?\s/i.test(name) && !PLACE.test(name) && words.every((word) => /^\p{Lu}/u.test(word) || PARTICLE.test(word));
  return isPerson ? `Dr ${name}` : name;
}

/** Le nom en haut d'une ordonnance : celui que le médecin y a écrit. S'il vient d'office du compte, il suit Paramètres. */
export function headName(template, doctor) {
  const written = String(template?.cabinet_name || '').trim();
  const isFromAccount = TITLE.test(written) && (!/\s/.test(cleanName(written)) || cleanName(written) === cleanName(doctor?.full_name));
  return !written || isFromAccount ? paperName(doctor) : written;
}

/** Remplace le nom de connexion dès la lecture d'un compte : aucun écran ni aucun papier n'a à y penser. */
export function showChosenNames(client) {
  const { auth, entities } = client;
  const readMe = auth.me.bind(auth);
  auth.me = async () => withChosenName(await readMe());
  client.entities = new Proxy(entities, {
    get(target, entityName) {
      const entity = target[entityName];
      if (entityName !== 'User') return entity;
      const lists = ['list', 'filter'].map((method) => [method, async (...args) => (await entity[method](...args)).map(withChosenName)]);
      return { ...entity, ...Object.fromEntries(lists), get: async (...args) => withChosenName(await entity.get(...args)) };
    },
  });
  return client;
}
