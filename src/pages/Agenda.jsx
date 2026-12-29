import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addDays, addWeeks, format, isSameDay, isSameMonth, isSameYear, isToday, isWeekend, startOfWeek } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { ChevronLeft, ChevronRight, Ellipsis, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useMedia } from '@/hooks/useMedia';
import { PANES } from '@/lib/screens';
import { cn } from '@/lib/utils';
import { ask } from '@/components/ask';
import PatientRemindersSystem from '@/components/reminders/PatientRemindersSystem';
import AgendaGrid from '../components/agenda/AgendaGrid';
import AgendaLinksDialog from '../components/agenda/AgendaLinksDialog';
import AppointmentForm from '../components/agenda/AppointmentForm';
import AppointmentNotifications from '../components/agenda/AppointmentNotifications';
import DoctorAvailabilityView from '../components/agenda/DoctorAvailabilityView';
import { tellGoogle } from '../components/agenda/googleAgenda';
import OnlineBookingDialog from '../components/agenda/OnlineBookingDialog';
import RecurringSlotManager from '../components/agenda/RecurringSlotManager';
import UnavailabilityManager from '../components/agenda/UnavailabilityManager';
import { useAgendaLinks } from '../components/agenda/useAgendaLinks';
import WaitingRoom from '../components/agenda/WaitingRoom';
import { usePractice } from '../components/cabinet/usePractice';
import RoomsPanel from '../components/agenda/RoomsPanel';
import { rendezVousDeSerie, suivantsDeSerie } from '../components/agenda/series';
import { usePracticeRooms } from '../components/agenda/usePracticeRooms';
import QuestionnaireDialog from '../components/questionnaire/QuestionnaireDialog';
import { useQuestionnaireStatus } from '../components/questionnaire/useQuestionnaires';
import {
  decrireConflits, dureeRdv, enAttente, genererCreneaux, getRdvPatientName, heureEnMinutes, minutesEnHeure, parseLocalDate, trouverConflits,
} from '../components/agenda/agendaUtils';
import { PERMISSIONS, usePermissions } from '../components/auth/RBACGuard';
import { callSecretariat, isSecretariat } from '../components/secretariat/secretariat';
import { isMember } from '@/lib/practice';
import { hasAgenda, isNurse } from '@/lib/staff';
import OfflineBanner from '../components/offline/OfflineBanner';
import { getCachedPatients, getCachedRendezVous } from '../components/offline/OfflineService';
import { useOnlineStatus } from '../components/OfflineIndicator';
import TeleconsultationScheduler from '../components/teleconsultation/TeleconsultationScheduler';
import { handleError, handleSuccess } from '../components/utils/ErrorHandler';
import { LoadingAgenda } from '../components/Loading';
import { doneWithUndo } from '@/lib/undo';

const TAILLE_LOT = 100;
const CLE_VUE = 'agenda_vue';
const HORS_AGENDA = ['Annulé', 'Report'];
/** Ce que Google montre d'un rendez-vous. Une arrivée ou un motif ne le regarde pas. */
const VU_PAR_GOOGLE = ['date', 'heure_debut', 'heure_fin', 'statut'];

/** « 12 janvier 2027 », « 11 - 15 janvier 2027 » ou « 28 décembre 2026 - 1 janvier 2027 ». */
const libellePeriode = (jours) => {
  const debut = jours[0];
  const fin = jours[jours.length - 1];
  const fins = format(fin, 'd MMMM yyyy', { locale: dateLocale });
  if (jours.length === 1) return `${format(debut, 'EEEE', { locale: dateLocale })} ${fins}`;
  if (isSameMonth(debut, fin)) return `${format(debut, 'd')} - ${fins}`;
  return `${format(debut, isSameYear(debut, fin) ? 'd MMMM' : 'd MMMM yyyy', { locale: dateLocale })} - ${fins}`;
};

/** Réglages de l'agenda : utiles de temps en temps, donc rangés dans un menu. */
const PANNEAUX = {
  absences: { label: 'Mes absences', largeur: 'max-w-xl' },
  creneaux: { label: 'Heures de consultation', largeur: 'max-w-2xl' },
  libres: { label: 'Plages encore libres', largeur: 'max-w-3xl' },
  salles: { label: 'Salles et appareils', largeur: 'max-w-md' },
  rappels: { label: 'Rappels aux patients', largeur: 'max-w-4xl' },
  enligne: { label: 'Rendez-vous en ligne', largeur: 'max-w-xl' },
  agendas: { label: 'Relier un agenda externe', largeur: 'max-w-xl' },
};

const AUCUNE = {};
const AUCUN = [];
const LIEU = 'lieu:';
/** Rendez-vous d'un patient connu, d'aujourd'hui aux trente prochains jours. */
const rendezVousAVenir = (all = []) => {
  const [debut, fin] = [new Date(), addDays(new Date(), 30)].map((date) => format(date, 'yyyy-MM-dd'));
  return all.filter((rdv) => rdv.patient_id && rdv.date >= debut && rdv.date <= fin && !HORS_AGENDA.includes(rdv.statut)).map(({ id }) => id).slice(0, 500);
};

export default function Agenda() {
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();
  // Un téléphone couché aussi montre un seul jour : une semaine y serait illisible.
  const isPhone = !useMedia(PANES);
  const [searchParams, setSearchParams] = useSearchParams();
  const dateDemandee = searchParams.get('date');
  // Lien d'un dossier : prendre rendez-vous pour ce patient à cette date.
  const patientDemande = searchParams.get('patient');
  // Lien de « À régler » ou d'une notification : ouvrir les rappels, les rendez-vous en ligne ou les agendas externes.
  const panneauDemande = searchParams.get('vue');
  const [currentDate, setCurrentDate] = useState(() => parseLocalDate(dateDemandee) || new Date());
  const [vueChoisie, setVueChoisie] = useState(() => localStorage.getItem(CLE_VUE) || 'semaine');
  // Sur téléphone, un jour à la fois : les noms restent lisibles.
  const vue = isPhone ? 'jour' : vueChoisie;
  const [formulaire, setFormulaire] = useState(null); // { rdv } à modifier, ou { creneau } à créer
  const [enDeplacement, setEnDeplacement] = useState(null);
  const [questionnairePour, setQuestionnairePour] = useState(null); // { id, name } du patient
  const [panneau, setPanneau] = useState(null); // clé de PANNEAUX, ou 'video'
  // Une personne (son e-mail), ou une salle : « lieu: » et son identifiant.
  const [filtre, setFiltre] = useState('all');
  const lieuFiltre = filtre.startsWith(LIEU) ? filtre.slice(LIEU.length) : '';
  const filterPraticien = lieuFiltre ? 'all' : filtre;
  const [montrerAnnules, setMontrerAnnules] = useState(false);
  const [montrerWeekend, setMontrerWeekend] = useState(false);

  // Les notifications ouvrent `Agenda?date=yyyy-MM-dd`, y compris depuis l'agenda lui-même.
  useEffect(() => {
    const date = parseLocalDate(dateDemandee);
    if (date) setCurrentDate(date);
  }, [dateDemandee]);

  useEffect(() => {
    if (!patientDemande) return;
    setFormulaire({ creneau: { date: dateDemandee, time: null, patientId: patientDemande } });
    // Retiré de l'adresse : recharger la page ne doit pas rouvrir le formulaire.
    setSearchParams(dateDemandee ? { date: dateDemandee } : {}, { replace: true });
  }, [patientDemande, dateDemandee, setSearchParams]);

  useEffect(() => {
    if (!Object.hasOwn(PANNEAUX, panneauDemande ?? '')) return;
    setPanneau(panneauDemande);
    setSearchParams(dateDemandee ? { date: dateDemandee } : {}, { replace: true });
  }, [panneauDemande, dateDemandee, setSearchParams]);

  useEffect(() => {
    if (!enDeplacement) return undefined;
    const arreter = (event) => { if (event.key === 'Escape') setEnDeplacement(null); };
    window.addEventListener('keydown', arreter);
    return () => window.removeEventListener('keydown', arreter);
  }, [enDeplacement]);

  const { data: currentUser } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  const { members } = usePractice();
  const { hasPermission } = usePermissions(currentUser);
  const canConsult = hasPermission(PERMISSIONS.CREATE_CONSULTATIONS);
  const canBill = isSecretariat(currentUser) && hasPermission(PERMISSIONS.CREATE_INVOICES);
  const canPrepare = isSecretariat(currentUser) && isMember(currentUser);
  const estPraticien = hasAgenda(currentUser);
  const liens = useAgendaLinks({ enabled: isOnline });
  const { rooms } = usePracticeRooms({ enabled: isOnline });
  const origines = useMemo(() => Object.fromEntries(liens.map(({ id, nom }) => [id, nom])), [liens]);

  const { data: agendaData, isLoading, isError, refetch } = useQuery({
    networkMode: 'always', // sans quoi la lecture du cache local reste en pause hors ligne
    queryKey: ['agendaData', isOnline ? 'online' : 'offline'],
    queryFn: async () => {
      if (isOnline) {
        const [rendezVous, patients, users, slots] = await Promise.all([
          base44.entities.RendezVous.list('-date'),
          base44.entities.Patient.list(),
          base44.entities.User.list().catch(() => []),
          base44.entities.CalendarSlot.list('-start_time').catch(() => []),
        ]);
        return { rendezVous, patients, users: users.filter(hasAgenda), slots };
      }
      const [rendezVous, patients] = await Promise.all([getCachedRendezVous(), getCachedPatients()]);
      return { rendezVous, patients, users: [], slots: [] };
    },
  });

  const rafraichir = () => {
    queryClient.invalidateQueries({ queryKey: ['agendaData'] });
    queryClient.invalidateQueries({ queryKey: ['doctor-availability'] });
  };
  // Google reçoit la nouvelle heure sans qu'on le demande ; sa réponse change la fiche.
  const prevenirGoogle = async (id) => { if (await tellGoogle(id)) rafraichir(); };
  const apresChangement = (id, data) => { rafraichir(); if (VU_PAR_GOOGLE.some((champ) => champ in data)) prevenirGoogle(id); };
  // `avant` : les valeurs d'origine, quand le changement peut s'annuler d'un geste.
  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.RendezVous.update(id, data),
    onSuccess: (_, { id, data, avant, message = 'Rendez-vous mis à jour', retour }) => {
      apresChangement(id, data);
      if (avant) doneWithUndo(message, async () => { await base44.entities.RendezVous.update(id, avant); apresChangement(id, avant); }, retour);
      else handleSuccess(message);
    },
    onError: (error) => handleError(error, "Le rendez-vous n'a pas été modifié"),
  });
  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.RendezVous.create(data),
    onSuccess: ({ id }) => { rafraichir(); prevenirGoogle(id); handleSuccess('Rendez-vous créé'); },
    onError: (error) => handleError(error, "Le rendez-vous n'a pas été créé"),
  });

  const serieMutation = useMutation({
    mutationFn: async ({ data, serie }) => {
      // La réponse d'un premier essai a pu se perdre : ce qui est déjà là n'est pas créé deux fois.
      const deja = await base44.entities.RendezVous.filter({ serie_id: serie.id }, 'date', 100);
      const manquants = rendezVousDeSerie(data, serie.dates, serie.id).filter(({ date }) => !deja.some((rdv) => rdv.date === date));
      if (manquants.length) await base44.entities.RendezVous.bulkCreate(manquants);
      return base44.entities.RendezVous.filter({ serie_id: serie.id }, 'date', 100);
    },
    onSuccess: async (crees) => {
      rafraichir();
      handleSuccess(`${crees.length} rendez-vous créés`);
      for (const { id } of crees) if (await tellGoogle(id)) rafraichir();
    },
    onError: (error) => handleError(error, "Les rendez-vous n'ont pas été créés"),
  });

  // Le formulaire reste ouvert en cas d'échec, pour ne pas perdre la saisie.
  const enregistrer = async (data, serie) => {
    try {
      if (serie) await serieMutation.mutateAsync({ data, serie });
      else if (formulaire.rdv) await updateMutation.mutateAsync({ id: formulaire.rdv.id, data });
      else await createMutation.mutateAsync(data);
      setFormulaire(null);
    } catch {
      // Erreur déjà signalée par onError.
    }
  };

  /** Demande confirmation si le rendez-vous en chevauche un autre ; vrai si on peut continuer. */
  const accepterConflits = async (rdv, verbe) => {
    const conflits = decrireConflits(trouverConflits(rdv, agendaData.rendezVous, agendaData.slots), agendaData.patients, rooms);
    return !conflits || ask({
      title: `${verbe} ce rendez-vous quand même ?`,
      text: `Il chevauche : ${conflits}.`,
      confirm: `${verbe} quand même`,
    });
  };

  const deplacer = async (rdv, date, heure) => {
    setEnDeplacement(null);
    if (rdv.agenda_lien_id || (rdv.date === date && rdv.heure_debut?.slice(0, 5) === heure)) return;
    const debut = heureEnMinutes(heure);
    const duree = dureeRdv(rdv);
    if (debut + duree >= 24 * 60) {
      toast.error('Le rendez-vous doit se terminer avant minuit.');
      return;
    }
    const data = { date, heure_debut: heure, heure_fin: minutesEnHeure(debut + duree) };
    if (await accepterConflits({ ...rdv, ...data }, 'Déplacer')) {
      updateMutation.mutate({ id: rdv.id, data, avant: { date: rdv.date, heure_debut: rdv.heure_debut, heure_fin: rdv.heure_fin || '' }, message: 'Rendez-vous déplacé' });
    }
  };

  // Ce que le secrétariat a déjà préparé pour les rendez-vous affichés : la marque se voit sur chacun.
  const aPreparer = canPrepare && isOnline ? rendezVousAVenir(agendaData?.rendezVous) : [];
  const { data: preparees } = useQuery({
    queryKey: ['preparedVisits', 'agenda', aPreparer.join()], enabled: aPreparer.length > 0,
    queryFn: async () => (await callSecretariat('prepared', { rendez_vous_ids: aPreparer })).prepared,
    select: (all) => Object.fromEntries(all.map((visite) => [visite.rendez_vous_id, visite])),
  });

  // Un rendez-vous n'est jamais supprimé : annulé, il libère la plage et reste consultable.
  const annuler = async (rdv) => {
    if (await ask({
      title: 'Annuler ce rendez-vous ?',
      text: "La plage est libérée. Le patient n'est pas prévenu.",
      confirm: 'Annuler le rendez-vous',
      cancel: 'Le garder',
    })) {
      // La consultation préparée pour cette heure n'attend plus personne. Elle est retirée avec lui : ce geste-là ne s'annule pas.
      const preparee = preparees?.[rdv.id]?.id;
      updateMutation.mutate({ id: rdv.id, data: { statut: 'Annulé' }, avant: preparee ? undefined : { statut: rdv.statut || 'Planifié' }, message: 'Rendez-vous annulé', retour: 'Le remettre' });
      if (preparee) callSecretariat('cancel_consultation', { consultation_id: preparee }).then(() => queryClient.invalidateQueries({ queryKey: ['preparedVisits'] })).catch(() => toast.warning('La consultation préparée est restée', { description: 'Retirez-la dans le dossier du patient, onglet Consultation.' }));
    }
  };
  /** Celui-ci et ceux de la même série qui restent à venir. Les séances déjà faites ne bougent pas. */
  const annulerSuivants = async (rdv) => {
    try {
      const suivants = suivantsDeSerie(rdv, await base44.entities.RendezVous.filter({ serie_id: rdv.serie_id }, 'date', 100));
      if (!suivants.length || !await ask({
        title: `Annuler ces ${suivants.length} rendez-vous ?`,
        text: "Celui-ci et tous ceux qui le suivent dans la série. Le patient n'est pas prévenu.",
        confirm: 'Annuler les rendez-vous',
        cancel: 'Les garder',
      })) return;
      const noter = async (statutDe) => {
        try {
          for (const suivant of suivants) await base44.entities.RendezVous.update(suivant.id, { statut: statutDe(suivant) });
        } finally {
          rafraichir();
        }
        for (const { id } of suivants) if (await tellGoogle(id)) rafraichir();
      };
      await noter(() => 'Annulé');
      const prepares = suivants.map(({ id }) => preparees?.[id]?.id).filter(Boolean);
      if (prepares.length) {
        await Promise.allSettled(prepares.map((id) => callSecretariat('cancel_consultation', { consultation_id: id })));
        queryClient.invalidateQueries({ queryKey: ['preparedVisits'] });
        handleSuccess(`${suivants.length} rendez-vous annulés`);
      } else doneWithUndo(`${suivants.length} rendez-vous annulés`, () => noter(({ statut }) => statut || 'Planifié'), 'Les remettre');
    } catch (error) {
      handleError(error, "Tous les rendez-vous n'ont pas été annulés");
    }
  };
  const retablir = async (rdv) => {
    if (await accepterConflits({ ...rdv, statut: 'Planifié' }, 'Rétablir')) {
      updateMutation.mutate({ id: rdv.id, data: { statut: 'Planifié' } });
    }
  };

  const noterArrivee = (rdv) => updateMutation.mutate({
    id: rdv.id, data: { arrive_a: enAttente(rdv) ? '' : format(new Date(), 'HH:mm') },
    avant: { arrive_a: rdv.arrive_a || '' }, message: enAttente(rdv) ? 'Arrivée effacée' : 'Arrivée notée',
  });

  // Praticien dont on gère les heures : celui du filtre, sinon l'utilisateur connecté.
  const praticienCreneaux = filterPraticien !== 'all' ? filterPraticien : currentUser?.email;

  // Lève une erreur en cas d'échec : la fenêtre reste alors ouverte.
  const enregistrerCreneaux = async (modeles, semaines) => {
    if (!praticienCreneaux) throw new Error('Utilisateur non identifié');
    const creneaux = genererCreneaux(modeles, { semaines, medecinEmail: praticienCreneaux, existants: agendaData?.slots || [] });
    try {
      for (let i = 0; i < creneaux.length; i += TAILLE_LOT) {
        await base44.entities.CalendarSlot.bulkCreate(creneaux.slice(i, i + TAILLE_LOT));
      }
    } finally {
      rafraichir();
    }
    return creneaux.length;
  };

  // La liste des utilisateurs n'est lisible que par un administrateur : on complète
  // avec les collègues du cabinet, les praticiens déjà présents dans les rendez-vous et l'utilisateur connecté.
  const praticiens = agendaData?.users.length ? [...agendaData.users] : members.filter(hasAgenda);
  const ajouterPraticien = (email, nom) => {
    if (email && !praticiens.some((p) => p.email === email)) praticiens.push({ email, full_name: nom || email });
  };
  if (estPraticien) ajouterPraticien(currentUser.email, currentUser.full_name);
  agendaData?.rendezVous.forEach((rdv) => ajouterPraticien(rdv.medecin_assigne));

  const rendezVous = useMemo(() => (agendaData?.rendezVous || []).filter((rdv) =>
    (filterPraticien === 'all' || rdv.medecin_assigne === filterPraticien) && (!lieuFiltre || [rdv.salle, rdv.appareil].includes(lieuFiltre))
      && (montrerAnnules || !HORS_AGENDA.includes(rdv.statut)),
  ), [agendaData, filterPraticien, lieuFiltre, montrerAnnules]);
  const slots = useMemo(
    // Dans l'agenda d'une salle, les heures de consultation de chacun n'apprennent rien.
    () => (lieuFiltre ? [] : agendaData?.slots || []).filter((slot) => filterPraticien === 'all' || slot.medecin_email === filterPraticien),
    [agendaData, filterPraticien, lieuFiltre],
  );

  const aujourdhui = format(new Date(), 'yyyy-MM-dd');
  const { data: questionnaires = {} } = useQuestionnaireStatus(
    rendezVous.filter((rdv) => rdv.date === aujourdhui && rdv.patient_id).map((rdv) => rdv.patient_id), { enabled: isOnline },
  );

  // Prendre rendez-vous depuis l'agenda d'une salle la réserve d'office.
  const lieuChoisi = lieuFiltre ? { [rooms.find(({ id }) => id === lieuFiltre)?.genre || 'salle']: lieuFiltre } : undefined;

  const cleJour = format(currentDate, 'yyyy-MM-dd');
  const semaine = useMemo(() => {
    const lundi = startOfWeek(parseLocalDate(cleJour), { weekStartsOn: 1 });
    return Array.from({ length: 7 }, (_, i) => addDays(lundi, i));
  }, [cleJour]);
  // Un week-end vide laisse sa place aux jours de travail.
  const jours = useMemo(() => (vue === 'jour' ? semaine.filter((jour) => format(jour, 'yyyy-MM-dd') === cleJour) : semaine.filter((jour) =>
    montrerWeekend || !isWeekend(jour) || isToday(jour) || rendezVous.some((rdv) => rdv.date === format(jour, 'yyyy-MM-dd')),
  )), [vue, semaine, cleJour, montrerWeekend, rendezVous]);

  const avancer = (sens) => setCurrentDate(vue === 'jour' ? addDays(currentDate, sens) : addWeeks(currentDate, sens));
  const choisirVue = (choix) => {
    setVueChoisie(choix);
    localStorage.setItem(CLE_VUE, choix);
  };

  return (
    <div data-full className="flex h-full flex-col gap-3 overflow-hidden px-4 pb-3 pt-2 short:gap-1.5 short:pb-1 short:pt-0 lg:px-6">
      <OfflineBanner />
      <AppointmentNotifications />

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <h1 className="sr-only">Agenda</h1>
        <div className="mr-auto flex items-center gap-1">
          <Button variant="ghost" size="icon" className="-ml-2" onClick={() => avancer(-1)} aria-label={vue === 'jour' ? 'Jour précédent' : 'Semaine précédente'}><ChevronLeft /></Button>
          <p className="text-xl font-semibold first-letter:uppercase sm:text-2xl" aria-live="polite">
            {isPhone ? format(currentDate, 'MMM yyyy', { locale: dateLocale }) : libellePeriode(jours)}
          </p>
          <Button variant="ghost" size="icon" onClick={() => avancer(1)} aria-label={vue === 'jour' ? 'Jour suivant' : 'Semaine suivante'}><ChevronRight /></Button>
          {!jours.some(isToday) && <Button variant="outline" size="sm" onClick={() => setCurrentDate(new Date())}>Aujourd&apos;hui</Button>}
        </div>

        {/* Petite tablette : ces choix passent ensemble sur la ligne suivante. */}
        {(!isPhone || praticiens.length > 1 || rooms.length > 0) && <div className="flex items-center gap-2 max-lg:order-last pane:max-lg:basis-full">
        {!isPhone && (
          <div role="group" aria-label="Affichage" className="flex rounded-full bg-secondary p-1">
            {[['jour', 'Jour'], ['semaine', 'Semaine']].map(([id, label]) => (
              <button
                key={id} type="button" aria-pressed={vue === id} onClick={() => choisirVue(id)}
                className={cn('min-h-8 rounded-full px-4 font-medium text-muted-foreground transition-colors [@media(pointer:coarse)]:min-h-10', vue === id && 'bg-card text-foreground shadow-md')}
              >{label}</button>
            ))}
          </div>
        )}
        {(praticiens.length > 1 || rooms.length > 0) && (
          <Select value={filtre} onValueChange={setFiltre}>
            <SelectTrigger className="w-auto max-w-[14rem] rounded-full" aria-label="Agenda de"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tout le cabinet</SelectItem>
              {praticiens.length > 1 && praticiens.map(({ email, full_name }) => <SelectItem key={email} value={email}>{full_name || email}</SelectItem>)}
              {rooms.length > 0 && (
                <SelectGroup>
                  <SelectLabel>Salles et appareils</SelectLabel>
                  {rooms.map(({ id, nom }) => <SelectItem key={id} value={`${LIEU}${id}`}><span translate="no">{nom}</span></SelectItem>)}
                </SelectGroup>
              )}
            </SelectContent>
          </Select>
        )}
        </div>}
        <Button onClick={() => setFormulaire({ creneau: { date: vue === 'jour' ? cleJour : null, time: null, lieu: lieuChoisi } })} aria-label="Nouveau rendez-vous">
          <Plus /> <span className="xl:hidden">RDV</span><span className="max-xl:hidden">Rendez-vous</span>
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" aria-label="Réglages de l'agenda"><Ellipsis /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {Object.entries(PANNEAUX).map(([id, { label }]) => <DropdownMenuItem key={id} onSelect={() => setPanneau(id)}>{label}</DropdownMenuItem>)}
            <DropdownMenuItem onSelect={() => setPanneau('video')}>Planifier une consultation vidéo</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem checked={montrerAnnules} onCheckedChange={setMontrerAnnules}>Montrer les rendez-vous annulés</DropdownMenuCheckboxItem>
            {!isPhone && <DropdownMenuCheckboxItem checked={montrerWeekend} onCheckedChange={setMontrerWeekend}>Toujours montrer le week-end</DropdownMenuCheckboxItem>}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <WaitingRoom rendezVous={rendezVous} patients={agendaData?.patients} canConsult={canConsult} questionnaires={questionnaires} />

      {isPhone && (
        <div className="grid shrink-0 grid-cols-7" role="group" aria-label="Jour affiché">
          {semaine.map((jour) => {
            const choisi = isSameDay(jour, currentDate);
            const nombre = rendezVous.filter((rdv) => rdv.date === format(jour, 'yyyy-MM-dd')).length;
            return (
              <button
                key={jour.toISOString()} type="button" aria-pressed={choisi} onClick={() => setCurrentDate(jour)}
                aria-label={`${format(jour, 'EEEE d MMMM', { locale: dateLocale })}, ${nombre} rendez-vous`}
                className="flex flex-col items-center gap-0.5 text-sm text-muted-foreground short:flex-row short:justify-center short:gap-1.5"
              >
                {format(jour, 'EEEEE', { locale: dateLocale }).toUpperCase()}
                <span className={cn(
                  'tabular grid h-10 w-10 place-items-center rounded-full text-lg short:h-9 short:w-9 font-semibold text-foreground',
                  isToday(jour) && 'bg-blush', choisi && 'bg-primary text-primary-foreground',
                )}>{format(jour, 'd')}</span>
                <span className={cn('h-1.5 w-1.5 rounded-full', nombre > 0 && 'bg-purple-400')} />
              </button>
            );
          })}
        </div>
      )}

      {enDeplacement && (
        <div role="status" className="flex shrink-0 flex-wrap items-center gap-3 rounded-2xl bg-blush px-4 py-2.5">
          <p className="flex-1">Touchez la nouvelle heure de <strong>{getRdvPatientName(enDeplacement, agendaData?.patients)}</strong>. Vous pouvez changer de semaine.</p>
          <Button variant="outline" size="sm" onClick={() => setEnDeplacement(null)}>Ne pas déplacer</Button>
        </div>
      )}

      <div className="min-h-0 flex-1">
        {isLoading ? (
          <LoadingAgenda days={jours.length} label="Chargement de l'agenda" />
        ) : isError ? (
          <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 text-muted-foreground">
            <p>L&apos;agenda n&apos;a pas pu être chargé.</p>
            <Button variant="outline" onClick={() => refetch()}>Réessayer</Button>
          </div>
        ) : (
          <AgendaGrid
            jours={jours} rendezVous={rendezVous} patients={agendaData.patients} slots={slots}
            enDeplacement={enDeplacement} canConsult={canConsult} canBill={canBill} canCare={isNurse(currentUser)} preparees={canPrepare ? preparees || AUCUNE : undefined} praticiens={praticiens} questionnaires={questionnaires}
            onPick={(date, time) => setFormulaire({ creneau: { date, time, lieu: lieuChoisi } })} onMove={deplacer}
            onSelectDay={(jour) => { setCurrentDate(jour); choisirVue('jour'); }}
            lieux={rooms} onEdit={(rdv) => setFormulaire({ rdv })} onCancel={annuler} onCancelNext={annulerSuivants} onRestore={retablir} onArrival={noterArrivee} onStartMove={setEnDeplacement}
            origines={origines} onLinkPatient={(rdv, patient) => updateMutation.mutate({ id: rdv.id, data: { patient_id: patient.id } })}
            onQuestionnaire={(rdv) => setQuestionnairePour({ id: rdv.patient_id, name: getRdvPatientName(rdv, agendaData.patients) })}
          />
        )}
      </div>

      {formulaire && (
        <Dialog open onOpenChange={(open) => { if (!open) setFormulaire(null); }}>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>{formulaire.rdv ? 'Modifier le rendez-vous' : 'Nouveau rendez-vous'}</DialogTitle></DialogHeader>
            <AppointmentForm
              appointment={formulaire.rdv} selectedSlot={formulaire.creneau} patients={agendaData?.patients || []}
              praticiens={praticiens} praticienParDefaut={filterPraticien !== 'all' ? filterPraticien : estPraticien ? currentUser.email : ''}
              rendezVous={agendaData?.rendezVous || AUCUN} slots={agendaData?.slots || AUCUN} lieux={rooms}
              onSave={enregistrer} onCancel={() => setFormulaire(null)}
            />
          </DialogContent>
        </Dialog>
      )}

      {PANNEAUX[panneau] && (
        <Dialog open onOpenChange={(open) => { if (!open) setPanneau(null); }}>
          <DialogContent className={PANNEAUX[panneau].largeur}>
            <DialogHeader><DialogTitle>{PANNEAUX[panneau].label}</DialogTitle></DialogHeader>
            {panneau === 'absences' && <UnavailabilityManager />}
            {panneau === 'creneaux' && (
              <RecurringSlotManager
                praticien={praticiens.length > 1 && (praticiens.find((p) => p.email === praticienCreneaux)?.full_name || praticienCreneaux)}
                onSave={enregistrerCreneaux} onClose={() => setPanneau(null)}
              />
            )}
            {panneau === 'salles' && <RoomsPanel />}
            {panneau === 'libres' && <DoctorAvailabilityView currentDate={currentDate} />}
            {panneau === 'rappels' && <PatientRemindersSystem />}
            {panneau === 'enligne' && <OnlineBookingDialog doctorEmail={filterPraticien !== 'all' ? filterPraticien : ''} />}
            {panneau === 'agendas' && <AgendaLinksDialog doctorEmail={filterPraticien !== 'all' ? filterPraticien : ''} />}
          </DialogContent>
        </Dialog>
      )}
      {questionnairePour && <QuestionnaireDialog patient={questionnairePour} onClose={() => setQuestionnairePour(null)} />}
      {panneau === 'video' && <TeleconsultationScheduler isOpen onClose={() => setPanneau(null)} />}
    </div>
  );
}
