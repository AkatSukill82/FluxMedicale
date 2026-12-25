import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

/** Ni médecin ni administrateur : ses factures passent par le serveur, au nom d'un médecin qui l'autorise. */
export const isSecretariat = (user) => !!user && !['admin', 'editor'].includes(user.role);

export const callSecretariat = async (action, payload = {}) => (await base44.functions.invoke('secretariat', { action, ...payload })).data;

const LAST_DOCTOR = 'fluxmed_facture_pour';
/** Le dernier médecin choisi sur ce poste, s'il autorise toujours. */
export const lastDoctorId = () => { try { return localStorage.getItem(LAST_DOCTOR); } catch { return null; } };
export const rememberDoctor = (id) => { try { localStorage.setItem(LAST_DOCTOR, id); } catch { /* navigation privée */ } };

/** Médecins pour qui cette personne facture. Vide pour un médecin : il facture en son nom. */
export function useBillingDoctors(user) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['billingDoctors', user?.id],
    queryFn: async () => (await callSecretariat('doctors')).doctors,
    enabled: isSecretariat(user) && !!user.facture_pour?.length,
    staleTime: 60_000,
  });
  return { doctors: data || [], isLoading, isError };
}
