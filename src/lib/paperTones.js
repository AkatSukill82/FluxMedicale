import { findSpecialty } from '../data/specialites.js';
import { formatInami } from './inami.js';

export { paperName } from './names.js';

export const INK = [36, 31, 56];
export const SOFT = [94, 89, 110];
export const LINE = [221, 217, 229];

/** Une couleur par sujet, les mêmes que dans la fiche du patient. Assez claires pour rester lisibles en noir et blanc. */
export const TONES = {
  ordonnance: { pale: [239, 249, 243], band: [216, 241, 225], edge: [178, 226, 196], ink: [25, 87, 54] },
  certificat: { pale: [255, 249, 236], band: [255, 239, 208], edge: [255, 224, 166], ink: [109, 73, 8] },
  consultation: { pale: [250, 246, 255], band: [240, 229, 254], edge: [226, 207, 251], ink: [85, 52, 122] },
  mesure: { pale: [239, 249, 251], band: [214, 240, 244], edge: [179, 225, 233], ink: [13, 85, 97] },
  neutre: { pale: [245, 244, 249], band: [233, 231, 241], edge: [211, 207, 225], ink: [55, 48, 82] },
};

/** Coordonnées d'un compte de médecin sous son nom, sur tous les papiers. `isOwn` : texte du médecin, jamais traduit. */
export const doctorLines = (doctor) => [
  doctor?.specialite && { text: findSpecialty(doctor.specialite)?.label || doctor.specialite },
  doctor?.numero_inami && { text: `N° INAMI : ${formatInami(doctor.numero_inami)}` },
  doctor?.adresse_cabinet && { text: doctor.adresse_cabinet, isOwn: true },
  doctor?.telephone_cabinet && { text: `Tél. : ${doctor.telephone_cabinet}` },
].filter(Boolean);
