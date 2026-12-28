import { FileText, FlaskConical, Hospital, Mail, ScanLine, Send } from 'lucide-react';
import { estMessageSortant } from '../ehealth/ehealthBoxUtils';

/** Une couleur et un dessin par genre de courrier, comme dans le dossier du patient. Le rouge reste à l'urgence. */
export const MESSAGE_TYPES = {
  LAB_RESULT: { label: 'Résultat labo', icon: FlaskConical, ink: 'text-sky-700', tile: 'bg-sky-100 text-sky-700', desk: 'bg-sky-50' },
  RADIOLOGY: { label: 'Imagerie', icon: ScanLine, ink: 'text-purple-700', tile: 'bg-purple-100 text-purple-700', desk: 'bg-purple-50' },
  DISCHARGE_REPORT: { label: 'Rapport de sortie', icon: Hospital, ink: 'text-green-700', tile: 'bg-green-100 text-green-700', desk: 'bg-green-50' },
  REFERRAL: { label: 'Courrier', icon: FileText, ink: 'text-yellow-700', tile: 'bg-yellow-100 text-yellow-700', desk: 'bg-yellow-50' },
  OTHER: { label: 'Autre', icon: Mail, ink: 'text-blue-700', tile: 'bg-blue-100 text-blue-700', desk: 'bg-blue-50' },
};
const SENT = { label: 'Envoi simulé', icon: Send, ink: 'text-orange-700', tile: 'bg-orange-100 text-orange-700', desk: 'bg-orange-50' };

export const PRIORITIES = { URGENT: 'Urgent', HIGH: 'Important', NORMAL: 'Normal', LOW: 'Faible' };
export const PRIORITY_TONES = { URGENT: 'bg-red-100 text-red-800', HIGH: 'bg-orange-100 text-orange-800' };

export const lookOfMessage = (message) => (estMessageSortant(message) ? SENT : MESSAGE_TYPES[message.message_type] || MESSAGE_TYPES.OTHER);
