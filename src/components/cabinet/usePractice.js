import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { isMember } from '@/lib/practice';

/** Collègues dont on partage les dossiers. Vide pour qui travaille seul. */
export function usePractice() {
  const { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  const shared = isMember(user);
  const { data } = useQuery({
    queryKey: ['practiceMembers', user?.cabinet_id],
    queryFn: async () => (await base44.functions.invoke('cabinet', { action: 'members' })).data,
    enabled: shared,
    staleTime: 10 * 60_000,
  });
  const members = data?.members || [];
  const nameOf = (email) => members.find((member) => member.email === email)?.full_name;
  return { user, shared, members, nameOf, pending: !!data?.pending };
}
