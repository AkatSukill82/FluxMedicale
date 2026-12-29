import { addDays, format, isValid, startOfDay } from 'date-fns';

/** Durée appliquée quand un rendez-vous n'indique ni heure de fin ni durée. */
export const DUREE_PAR_DEFAUT = 30;

/** Statuts qui ne bloquent plus la plage horaire du praticien. */
const STATUTS_LIBERES = ['Annulé', 'Report'];

/**
 * Lit une date « yyyy-MM-dd » en heure locale. `new Date('2026-01-01')` est
 * interprété en UTC et peut tomber la veille selon le fuseau.
 */
export function parseLocalDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '');
  if (!match) return null;
  const [annee, mois, jour] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(annee, mois - 1, jour);
  // Refuse les dates impossibles (31 février…), que Date reporte au mois suivant.
  return date.getMonth() === mois - 1 && date.getDate() === jour ? date : null;
}

/** « 9:05 », « 09:05 » ou « 09:05:00 » → minutes depuis minuit ; null si illisible. */
export function heureEnMinutes(heure) {
  const match = /^(\d{1,2}):(\d{2})/.exec(heure || '');
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes >= 0 && minutes < 24 * 60 ? minutes : null;
}

/** Minutes depuis minuit → « HH:mm », borné à 23:59. */
export function minutesEnHeure(minutes) {
  const borne = Math.min(Math.max(0, Math.round(minutes)), 24 * 60 - 1);
  return `${String(Math.floor(borne / 60)).padStart(2, '0')}:${String(borne % 60).padStart(2, '0')}`;
}

/** Durée d'un rendez-vous en minutes. */
export function dureeRdv(rdv) {
  const debut = heureEnMinutes(rdv?.heure_debut);
  const fin = heureEnMinutes(rdv?.heure_fin);
  if (debut !== null && fin !== null && fin > debut) return fin - debut;
  return Number(rdv?.duree_estimee) > 0 ? Number(rdv.duree_estimee) : DUREE_PAR_DEFAUT;
}

/** Un rendez-vous de 5 ou 10 minutes doit rester touchable au doigt. */
const DUREE_VISIBLE = 20;

/**
 * Place les rendez-vous d'une journée : ceux qui se chevauchent se partagent la largeur.
 *
 * @returns {{ rdv: object, debut: number, fin: number, colonne: number, nbColonnes: number }[]}  minutes depuis minuit
 */
export function placerRdv(rendezVous) {
  const places = rendezVous
    .map((rdv) => ({ rdv, debut: heureEnMinutes(rdv.heure_debut) }))
    .filter(({ debut }) => debut !== null)
    .map(({ rdv, debut }) => ({ rdv, debut, fin: Math.min(24 * 60, debut + Math.max(dureeRdv(rdv), DUREE_VISIBLE)) }))
    .sort((a, b) => a.debut - b.debut || b.fin - a.fin);

  let groupe = [];
  let finGroupe = -1;
  const fermer = () => {
    const nbColonnes = Math.max(0, ...groupe.map(({ colonne }) => colonne + 1));
    groupe.forEach((place) => { place.nbColonnes = nbColonnes; });
    groupe = [];
  };
  for (const place of places) {
    if (place.debut >= finGroupe) fermer();
    const occupees = groupe.filter((autre) => autre.fin > place.debut).map(({ colonne }) => colonne);
    place.colonne = 0;
    while (occupees.includes(place.colonne)) place.colonne += 1;
    groupe.push(place);
    finGroupe = Math.max(finGroupe, place.fin);
  }
  fermer();
  return places;
}

/** Nom affichable d'un patient, quel que soit l'usage déclaré du nom. */
export function getPatientDisplayName(patient) {
  const name = patient?.name?.find(n => n?.use === 'official') || patient?.name?.[0];
  if (!name) return '';
  return `${(name.given || []).join(' ')} ${name.family || ''}`.trim();
}

/** Nom à afficher pour un rendez-vous ; les réservations en ligne n'ont pas de patient_id. */
export function getRdvPatientName(rdv, patients = []) {
  const patient = rdv?.patient_id ? patients.find(p => p.id === rdv.patient_id) : null;
  return getPatientDisplayName(patient)
    || `${rdv?.patient_prenom || ''} ${rdv?.patient_nom || ''}`.trim()
    || 'Patient inconnu';
}

/** Mots sans majuscules, accents ni signes : « Léa d'Hondt » donne « lea », « d », « hondt ». */
const motsDe = (texte) => (texte || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const CIVILITES = ['m', 'mr', 'mme', 'mlle', 'monsieur', 'madame', 'mevr', 'dhr'];
const MAX_PROPOSITIONS = 3;

/**
 * Patients que désigne peut-être le titre d'un rendez-vous venu d'un autre agenda, ou le nom écrit en ligne. À confirmer par la
 * personne : deux patients peuvent porter le même nom. Jamais un patient d'ailleurs, ni un qui refuse le partage.
 */
export function proposerPatients(rdv, patients = []) {
  if ((!rdv.agenda_lien_id && rdv.source !== 'en_ligne') || rdv.patient_id) return [];
  const titre = motsDe([rdv.patient_prenom, rdv.patient_nom].filter(Boolean).join(' '));
  const partages = patients.filter((patient) => (patient.cabinet_id ?? rdv.cabinet_id) === rdv.cabinet_id);
  const nommes = partages.filter(({ name }) => name?.some(({ family, given }) => {
    const [nom, prenom] = [motsDe(family), motsDe(given?.[0])];
    if (!nom.length || !prenom.length || !nom.every((mot) => titre.includes(mot))) return false;
    // « M. Delvaux » peut être Marc ; « Anne Delvaux », jamais.
    return prenom.every((mot) => titre.includes(mot))
      || titre.every((mot) => nom.includes(mot) || CIVILITES.includes(mot) || mot === prenom[0][0]);
  }));
  return nommes.length <= MAX_PROPOSITIONS ? nommes : [];
}

/** L'arrivée se note le jour même, tant que la consultation n'a pas commencé. */
export const peutArriver = (rdv, aujourdhui = format(new Date(), 'yyyy-MM-dd')) =>
  rdv.date === aujourdhui && !['En cours', 'Terminé', ...STATUTS_LIBERES].includes(rdv.statut);

/** Patient arrivé, que le médecin n'a pas encore vu. */
export const enAttente = (rdv, aujourdhui) => !!rdv.arrive_a && peutArriver(rdv, aujourdhui);

/** Intervalle local [début, fin[ d'un créneau, ou null si les dates sont inexploitables. */
export function intervalleCreneau(slot) {
  const debut = new Date(slot?.start_time || NaN);
  const fin = new Date(slot?.end_time || NaN);
  if (!isValid(debut) || !isValid(fin) || fin <= debut) return null;
  return { debut, fin };
}

/** Intervalle local [début, fin[ d'un rendez-vous, ou null. */
export function intervalleRdv(rdv) {
  const jour = parseLocalDate(rdv?.date);
  const minutes = heureEnMinutes(rdv?.heure_debut);
  if (!jour || minutes === null) return null;
  const debut = new Date(jour.getFullYear(), jour.getMonth(), jour.getDate(), 0, minutes);
  return { debut, fin: new Date(debut.getTime() + dureeRdv(rdv) * 60000) };
}

export const seChevauchent = (a, b) => !!a && !!b && a.debut < b.fin && b.debut < a.fin;

/** Deux éléments concernent le même agenda ; sans praticien précisé, on alerte par prudence. */
const memePraticien = (a, b) => !a || !b || a === b;

/** Salle ou appareil que les deux rendez-vous demandent. */
const lieuCommun = (a, b) => ['salle', 'appareil'].map((champ) => a[champ] && a[champ] === b[champ] && a[champ]).find(Boolean);

/**
 * Rendez-vous et indisponibilités qui empiètent sur le rendez-vous proposé. `lieux` : ceux d'un collègue qui
 * occupent la même salle ou le même appareil.
 */
export function trouverConflits(rdv, rendezVous = [], slots = []) {
  const intervalle = intervalleRdv(rdv);
  if (!intervalle || STATUTS_LIBERES.includes(rdv.statut)) return { rendezVous: [], lieux: [], blocages: [] };
  const enMemeTemps = rendezVous.filter(autre =>
    autre.id !== rdv.id &&
    autre.date === rdv.date &&
    !STATUTS_LIBERES.includes(autre.statut) &&
    seChevauchent(intervalle, intervalleRdv(autre))
  );
  const duPraticien = (autre) => memePraticien(autre.medecin_assigne, rdv.medecin_assigne);
  return {
    rendezVous: enMemeTemps.filter(duPraticien),
    lieux: enMemeTemps.filter((autre) => !duPraticien(autre)).map((autre) => ({ rdv: autre, lieu: lieuCommun(rdv, autre) })).filter(({ lieu }) => lieu),
    blocages: slots.filter(slot =>
      slot.type === 'Bloque' &&
      memePraticien(slot.medecin_email, rdv.medecin_assigne) &&
      seChevauchent(intervalle, intervalleCreneau(slot))
    )
  };
}

/** Nom d'une salle ou d'un appareil ; vide s'il a été supprimé. */
export const nomDuLieu = (id, lieux = []) => lieux.find((lieu) => lieu.id === id)?.nom || '';
/** « Salle 2, Échographe » : ce que réserve ce rendez-vous. */
export const nomsDesLieux = (rdv, lieux) => [rdv.salle, rdv.appareil].map((id) => nomDuLieu(id, lieux)).filter(Boolean).join(', ');

/** Phrase décrivant les conflits, ou chaîne vide s'il n'y en a pas. */
export function decrireConflits(conflits, patients = [], lieux = []) {
  const heureEtNom = (rdv) => `${rdv.heure_debut} - ${getRdvPatientName(rdv, patients)}`;
  const phrases = [
    ...conflits.rendezVous.map(heureEtNom),
    ...conflits.lieux.map(({ rdv, lieu }) => `${heureEtNom(rdv)} (${nomDuLieu(lieu, lieux)})`),
  ];
  if (conflits.blocages.length > 0) phrases.push('plage indisponible');
  return phrases.join(', ');
}

/**
 * Transforme des modèles hebdomadaires en CalendarSlot datés, à partir
 * d'aujourd'hui et pour `semaines` semaines. Les plages déjà couvertes par un
 * créneau existant du praticien (même début et même fin) sont ignorées.
 */
export function genererCreneaux(modeles, { semaines, medecinEmail, existants = [], maintenant = new Date() }) {
  const cle = (debut, fin) => `${debut.getTime()}-${fin.getTime()}`;
  const dejaPresents = new Set(
    existants
      .filter(slot => slot.medecin_email === medecinEmail)
      .map(intervalleCreneau)
      .filter(Boolean)
      .map(({ debut, fin }) => cle(debut, fin))
  );
  const resultat = [];
  const aujourdhui = startOfDay(maintenant);

  for (let i = 0; i < semaines * 7; i++) {
    const jour = addDays(aujourdhui, i);
    const jourIso = Number(format(jour, 'i')); // 1 = lundi … 7 = dimanche
    modeles.filter(m => Number(m.dayOfWeek) === jourIso).forEach(modele => {
      const debutPlage = heureEnMinutes(modele.startTime);
      const finPlage = heureEnMinutes(modele.endTime);
      const duree = Number(modele.slotDuration);
      if (debutPlage === null || finPlage === null || !(duree > 0)) return;

      for (let m = debutPlage; m + duree <= finPlage; m += duree) {
        const debut = new Date(jour.getFullYear(), jour.getMonth(), jour.getDate(), 0, m);
        const fin = new Date(jour.getFullYear(), jour.getMonth(), jour.getDate(), 0, m + duree);
        if (debut < maintenant || dejaPresents.has(cle(debut, fin))) continue;
        dejaPresents.add(cle(debut, fin));
        resultat.push({
          medecin_email: medecinEmail,
          start_time: debut.toISOString(),
          end_time: fin.toISOString(),
          type: modele.type,
          statut: 'Disponible'
        });
      }
    });
  }
  return resultat;
}
