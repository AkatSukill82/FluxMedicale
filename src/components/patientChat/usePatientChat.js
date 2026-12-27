import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { usageRefusal } from '@/lib/patientChoices';

const EVERY = 30_000;
const PAGE = 500;

export const callPatientChat = async (payload) => (await base44.functions.invoke('patientChat', payload)).data;

/** Pourquoi aucun message ne passe pour ce patient, ou null. Le serveur vérifie la même chose. */
export const chatRefusal = (patient) => (patient.statut === 'Décédé' ? 'Le patient est noté décédé.' : usageRefusal(patient, 'messages'));

/** Conversation d'un patient. Après la réunion de deux dossiers, il peut y en avoir deux : celle qui est ouverte compte. */
export const usePatientChat = (patientId, enabled = true) => useQuery({
  queryKey: ['patientChat', patientId],
  queryFn: async () => {
    const [chats, messages] = await Promise.all([
      base44.entities.PatientChat.filter({ patient_id: patientId }, '-last_at', 20),
      base44.entities.PatientChatMessage.filter({ patient_id: patientId }, '-sent_at', PAGE),
    ]);
    return { chat: chats.find((c) => c.status === 'ouvert') || chats[0] || null, isUnread: chats.some((c) => c.unread), messages: messages.reverse() };
  },
  enabled, refetchInterval: EVERY, staleTime: 0,
});

/** Conversations que ce médecin peut lire, les plus récentes d'abord. */
export const usePatientChats = (enabled) => useQuery({
  queryKey: ['patientChats'],
  queryFn: async () => (await base44.entities.PatientChat.list('-last_at', 200)).filter((chat) => chat.last_from),
  enabled, refetchInterval: EVERY, staleTime: 0,
});

export function useChatAction(patientId, options) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => callPatientChat({ patient_id: patientId, ...payload }),
    ...options,
    onSettled: () => { for (const queryKey of [['patientChat', patientId], ['patientChats']]) queryClient.invalidateQueries({ queryKey }); },
  });
}
