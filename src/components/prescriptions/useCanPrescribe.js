import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { PERMISSIONS, usePermissions } from '@/components/auth/RBACGuard';

/** Droit de prescrire de l'utilisateur connecté (même règle que le dossier patient). */
export function useCanPrescribe() {
  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });
  return usePermissions(currentUser).hasPermission(PERMISSIONS.CREATE_PRESCRIPTIONS);
}
