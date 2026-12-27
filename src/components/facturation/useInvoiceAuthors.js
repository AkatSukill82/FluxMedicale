import { useAuth } from '@/lib/AuthContext';
import { usePractice } from '../cabinet/usePractice';

/**
 * Qui a fait cette attestation, et au nom de quel médecin.
 *
 * @returns {(invoice: object) => { doctor: string, creator: string }}  noms prêts à afficher, vides s'ils sont inconnus
 */
export function useInvoiceAuthors() {
  const { user } = useAuth();
  const { members } = usePractice();
  const doctorName = (id) => (id && id === user?.id ? user.full_name || user.email : members.find((member) => member.id === id)?.full_name) || '';
  return (invoice) => {
    const name = invoice.medecin_nom || doctorName(invoice.medecin_id || invoice.created_by_id);
    const doctor = name && `Dr ${name}`;
    return { doctor, creator: invoice.encode_par || (invoice.stagiaire_nom ? `Dr ${invoice.stagiaire_nom}` : doctor) };
  };
}
