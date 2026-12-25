import React, { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Calendar, Edit } from 'lucide-react';
import { format } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { getRdvPatientName, parseLocalDate } from './agendaUtils';

const CLE_AGENDA = ['agendaData', 'online'];

const notifier = (rdv, patients, estNouveau) => {
  const Icone = estNouveau ? Calendar : Edit;
  const date = parseLocalDate(rdv.date);
  toast[estNouveau ? 'success' : 'info'](
    <div className="flex items-start gap-3">
      <Icone className={`w-5 h-5 mt-0.5 ${estNouveau ? 'text-blue-600' : 'text-orange-600'}`} />
      <div>
        <p className="font-semibold">
          {estNouveau ? 'Nouveau rendez-vous' : `Rendez-vous ${rdv.statut === 'Annulé' ? 'annulé' : 'modifié'}`}
        </p>
        <p className="text-sm text-slate-600">
          {getRdvPatientName(rdv, patients)}
          {date && ` • ${format(date, 'dd MMMM', { locale: dateLocale })}`} à {rdv.heure_debut}
        </p>
      </div>
    </div>,
    { duration: 5000 }
  );
};

/**
 * Composant qui surveille les changements faits ailleurs dans les RDV
 * (autre poste, réservation en ligne), prévient l'utilisateur et rafraîchit l'agenda.
 */
export default function AppointmentNotifications() {
  const queryClient = useQueryClient();
  // id → updated_date déjà vus. null tant que le premier chargement n'a pas servi de référence.
  const connus = useRef(null);
  const derniereDate = useRef('');

  // Surveiller les RDV toutes les 30 secondes, les plus récemment modifiés d'abord.
  const { data: appointments } = useQuery({
    queryKey: ['appointments-notifications'],
    queryFn: () => base44.entities.RendezVous.list('-updated_date', 100),
    refetchInterval: 30000,
    refetchIntervalInBackground: false
  });

  useEffect(() => {
    if (!appointments) return;
    const premierPassage = connus.current === null;
    const seuil = derniereDate.current;
    const precedents = connus.current || new Map();
    const agenda = queryClient.getQueryData(CLE_AGENDA);

    // Les changements faits depuis cet écran sont déjà dans agendaData : pas de notification.
    const dejaAffiche = (rdv) =>
      agenda?.rendezVous?.some(r => r.id === rdv.id && r.updated_date === rdv.updated_date);
    const changes = premierPassage ? [] : appointments.filter(rdv =>
      rdv.updated_date > seuil &&
      precedents.get(rdv.id) !== rdv.updated_date &&
      !dejaAffiche(rdv)
    );

    // Un agenda externe qu'on vient de relier en apporte des centaines d'un coup.
    const aDire = changes.length > 5 ? changes.filter(rdv => !rdv.agenda_lien_id) : changes;
    aDire.slice(0, 5).forEach(rdv => notifier(rdv, agenda?.patients || [], rdv.created_date > seuil));
    if (aDire.length > 5) toast.info(`${aDire.length - 5} autre(s) rendez-vous modifié(s)`);
    if (changes.length > 0) queryClient.invalidateQueries({ queryKey: ['agendaData'] });

    connus.current = new Map(appointments.map(rdv => [rdv.id, rdv.updated_date]));
    derniereDate.current = appointments.reduce(
      (max, rdv) => (rdv.updated_date > max ? rdv.updated_date : max), seuil
    );
  }, [appointments, queryClient]);

  return null; // Composant invisible
}
