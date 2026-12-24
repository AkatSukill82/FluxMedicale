import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { cn } from '@/lib/utils';
import { Card, CardContent } from "@/components/ui/card";
import { Plus, ChevronLeft, ChevronRight, Clock, Loader2, Video, Calendar, Bell, Ban, CalendarCheck } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { format, addWeeks, subWeeks, startOfWeek, endOfWeek, isSameMonth, isSameYear } from "date-fns";
import { fr } from "date-fns/locale";
import { motion, AnimatePresence } from "framer-motion";
import { DragDropContext } from "@hello-pangea/dnd";
import { toast } from "sonner";
import { handleError, handleSuccess } from '../components/utils/ErrorHandler';
import { useOnlineStatus } from '../components/OfflineIndicator';
import { getCachedRendezVous, getCachedPatients } from '../components/offline/OfflineService';
import OfflineBanner from '../components/offline/OfflineBanner';

import WeeklyCalendar from "../components/agenda/WeeklyCalendar";
import AppointmentForm from "../components/agenda/AppointmentForm";
import RecurringSlotManager from "../components/agenda/RecurringSlotManager";
import UnavailabilityManager from "../components/agenda/UnavailabilityManager";
import ReminderSettings from "../components/agenda/ReminderSettings";
import DoctorAvailabilityView from "../components/agenda/DoctorAvailabilityView";
import AppointmentNotifications from "../components/agenda/AppointmentNotifications";
import TeleconsultationScheduler from "../components/teleconsultation/TeleconsultationScheduler";
import GoogleCalendarSync from "../components/agenda/GoogleCalendarSync";
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import PatientRemindersSystem from '@/components/reminders/PatientRemindersSystem';
import { usePermissions, PERMISSIONS } from '../components/auth/RBACGuard';
import {
  decrireConflits, dureeRdv, genererCreneaux, heureEnMinutes, minutesEnHeure, parseLocalDate, trouverConflits
} from '../components/agenda/agendaUtils';

const TAILLE_LOT = 100;

// Libellé de la semaine, y compris à cheval sur deux mois ou deux années.
const libelleSemaine = (debut, fin) => {
  if (isSameMonth(debut, fin)) return format(debut, 'MMMM yyyy', { locale: fr });
  const formatDebut = isSameYear(debut, fin) ? 'MMMM' : 'MMMM yyyy';
  return `${format(debut, formatDebut, { locale: fr })} - ${format(fin, 'MMMM yyyy', { locale: fr })}`;
};

export default function Agenda() {
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();
  const [searchParams, setSearchParams] = useSearchParams();
  const dateDemandee = searchParams.get('date');
  // Lien d'un dossier : prendre rendez-vous pour ce patient à cette date.
  const patientDemande = searchParams.get('patient');
  const [currentDate, setCurrentDate] = useState(() => parseLocalDate(dateDemandee) || new Date());
  const [showForm, setShowForm] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState(null); // { date, time, patientId }
  const [editingAppointment, setEditingAppointment] = useState(null);
  const [showRecurringSlots, setShowRecurringSlots] = useState(false);
  const [showUnavailability, setShowUnavailability] = useState(false);
  const [showReminders, setShowReminders] = useState(false);
  const [showAvailability, setShowAvailability] = useState(false);
  const [showTeleconsultation, setShowTeleconsultation] = useState(false);
  const [showGoogleSync, setShowGoogleSync] = useState(false);
  const [filterPraticien, setFilterPraticien] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');

  // Les notifications ouvrent `Agenda?date=yyyy-MM-dd`, y compris depuis l'agenda lui-même.
  useEffect(() => {
    const date = parseLocalDate(dateDemandee);
    if (date) setCurrentDate(date);
  }, [dateDemandee]);

  useEffect(() => {
    if (!patientDemande) return;
    setSelectedSlot({ date: dateDemandee, time: null, patientId: patientDemande });
    setEditingAppointment(null);
    setShowForm(true);
    // Retiré de l'adresse : recharger la page ne doit pas rouvrir le formulaire.
    setSearchParams(dateDemandee ? { date: dateDemandee } : {}, { replace: true });
  }, [patientDemande, dateDemandee, setSearchParams]);

  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });
  const canConsult = usePermissions(currentUser).hasPermission(PERMISSIONS.CREATE_CONSULTATIONS);

  const { data: agendaData, isLoading, isError, refetch } = useQuery({
    networkMode: 'always', // sans quoi la lecture du cache local reste en pause hors ligne
    queryKey: ['agendaData', isOnline ? 'online' : 'offline'],
    queryFn: async () => {
      if (isOnline) {
        const [rendezVous, patients, users, slots] = await Promise.all([
          base44.entities.RendezVous.list("-date"),
          base44.entities.Patient.list(),
          base44.entities.User.list().catch(() => []),
          base44.entities.CalendarSlot.list('-start_time').catch(() => [])
        ]);
        return { rendezVous, patients, users: users.filter(u => ['admin', 'editor'].includes(u.role)), slots };
      }
      // Offline: load from cache
      const [rendezVous, patients] = await Promise.all([
        getCachedRendezVous(),
        getCachedPatients()
      ]);
      return { rendezVous, patients, users: [], slots: [] };
    }
  });

  const updateAppointmentMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.RendezVous.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['agendaData'] });
      queryClient.invalidateQueries({ queryKey: ['doctor-availability'] });
      handleSuccess("Rendez-vous mis à jour");
    },
    onError: (error) => handleError(error, "Rendez-vous")
  });

  const createAppointmentMutation = useMutation({
    mutationFn: (data) => base44.entities.RendezVous.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['agendaData'] });
      queryClient.invalidateQueries({ queryKey: ['doctor-availability'] });
      handleSuccess("Rendez-vous créé");
      setShowForm(false);
    },
    onError: (error) => handleError(error, "Création rendez-vous")
  });

  // Le formulaire reste ouvert en cas d'échec, pour ne pas perdre la saisie.
  const handleSaveAppointment = async (appointmentData) => {
    try {
      if (editingAppointment) {
        await updateAppointmentMutation.mutateAsync({ id: editingAppointment.id, data: appointmentData });
        setShowForm(false);
        setEditingAppointment(null);
      } else {
        await createAppointmentMutation.mutateAsync(appointmentData);
      }
    } catch {
      // Erreur déjà signalée par onError.
    }
  };

  const handleNewAppointment = (date = null, time = null) => {
    setSelectedSlot({ date, time });
    setEditingAppointment(null);
    setShowForm(true);
  };

  const handleEditAppointment = (appointment) => {
    setEditingAppointment(appointment);
    setSelectedSlot(null);
    setShowForm(true);
  };

  const handleOnDragEnd = (result) => {
    if (!result.destination || result.destination.droppableId === result.source.droppableId) return;

    const { draggableId } = result;
    const rdv = agendaData?.rendezVous.find(r => r.id === draggableId);

    if (!rdv) return;

    // destination.droppableId format: 'day-YYYYMMDD-HH'
    const parts = result.destination.droppableId.split('-');
    const dateStr = parts[1]; // YYYYMMDD
    const time = parts[2]; // HH
    
    const newDate = `${dateStr.slice(0,4)}-${dateStr.slice(4,6)}-${dateStr.slice(6,8)}`;
    // Conserve les minutes et la durée : 10h20-10h50 déposé sur 14h devient 14h20-14h50.
    const debut = Number(time) * 60 + ((heureEnMinutes(rdv.heure_debut) ?? 0) % 60);
    const duree = dureeRdv(rdv);
    if (debut + duree >= 24 * 60) {
      toast.error('Le rendez-vous doit se terminer avant minuit.');
      return;
    }
    const data = { date: newDate, heure_debut: minutesEnHeure(debut), heure_fin: minutesEnHeure(debut + duree) };

    const conflits = decrireConflits(
      trouverConflits({ ...rdv, ...data }, agendaData.rendezVous, agendaData.slots),
      agendaData.patients
    );
    if (conflits && !confirm(`Ce rendez-vous chevauche : ${conflits}.\nLe déplacer quand même ?`)) return;

    updateAppointmentMutation.mutate({ id: rdv.id, data });
  };

  // Praticien dont on gère les créneaux : celui du filtre, sinon l'utilisateur connecté.
  const praticienCreneaux = filterPraticien !== 'all' ? filterPraticien : currentUser?.email;

  // Lève une erreur en cas d'échec : le gestionnaire reste alors ouvert.
  const handleSaveRecurringSlots = async (modeles, semaines) => {
    if (!praticienCreneaux) throw new Error('Utilisateur non identifié');
    const creneaux = genererCreneaux(modeles, {
      semaines,
      medecinEmail: praticienCreneaux,
      existants: agendaData?.slots || []
    });
    try {
      for (let i = 0; i < creneaux.length; i += TAILLE_LOT) {
        await base44.entities.CalendarSlot.bulkCreate(creneaux.slice(i, i + TAILLE_LOT));
      }
    } finally {
      queryClient.invalidateQueries({ queryKey: ['agendaData'] });
      queryClient.invalidateQueries({ queryKey: ['doctor-availability'] });
    }
    return creneaux.length;
  };

  const handleSaveReminderSettings = async (settings) => {
    localStorage.setItem('reminder_settings', JSON.stringify(settings));
  };

  const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(currentDate, { weekStartsOn: 1 });

  // La liste des utilisateurs n'est lisible que par un administrateur : on complète
  // avec les praticiens déjà présents dans les rendez-vous et l'utilisateur connecté.
  const praticiens = [...(agendaData?.users || [])];
  const ajouterPraticien = (email, nom) => {
    if (email && !praticiens.some(p => p.email === email)) praticiens.push({ email, full_name: nom || email });
  };
  if (['admin', 'editor'].includes(currentUser?.role)) ajouterPraticien(currentUser.email, currentUser.full_name);
  agendaData?.rendezVous.forEach(rdv => ajouterPraticien(rdv.medecin_assigne));

  const praticienParDefaut = filterPraticien !== 'all'
    ? filterPraticien
    : (['admin', 'editor'].includes(currentUser?.role) ? currentUser.email : '');

  const filteredRendezVous = agendaData?.rendezVous.filter(rdv => {
    const practicienMatch = filterPraticien === 'all' || rdv.medecin_assigne === filterPraticien;
    const statusMatch = filterStatus === 'all' || (rdv.statut || 'Planifié') === filterStatus;
    return practicienMatch && statusMatch;
  }) || [];

  const filteredSlots = (agendaData?.slots || []).filter(slot =>
    filterPraticien === 'all' || slot.medecin_email === filterPraticien
  );

  // Un rendez-vous n'est jamais supprimé : annulé, il reste visible (barré, filtre
  // « Annulé ») et libère la plage.
  const handleCancelAppointment = (appointmentId) => {
    if (confirm("Annuler ce rendez-vous ? Il reste dans l'agenda, barré, et la plage est libérée. Le patient n'est pas prévenu.")) {
      updateAppointmentMutation.mutate({ id: appointmentId, data: { statut: 'Annulé' } });
    }
  };

  const handleRestoreAppointment = (rdv) => {
    const conflits = decrireConflits(
      trouverConflits({ ...rdv, statut: 'Planifié' }, agendaData.rendezVous, agendaData.slots),
      agendaData.patients
    );
    if (conflits && !confirm(`Ce rendez-vous chevauche : ${conflits}.\nLe rétablir quand même ?`)) return;
    updateAppointmentMutation.mutate({ id: rdv.id, data: { statut: 'Planifié' } });
  };

  return (
    <DragDropContext onDragEnd={handleOnDragEnd}>
      <div className="h-full flex flex-col overflow-hidden px-4 pb-3 lg:px-6">
        <OfflineBanner />
        <AppointmentNotifications />
        
        {/* Barre d'outils : elle passe à la ligne, rien n'est caché */}
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 pb-3">
          <div className="mr-auto flex flex-wrap items-baseline gap-x-3">
            <h1 className="text-2xl font-extrabold leading-tight md:text-3xl">Agenda</h1>
            <span className="whitespace-nowrap font-semibold text-muted-foreground">
              {libelleSemaine(weekStart, weekEnd)}
            </span>
          </div>

          <div className="order-1 flex w-full items-center gap-2 sm:order-none sm:w-auto">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setCurrentDate(subWeeks(currentDate, 1))}
              aria-label="Semaine précédente"
            >
              <ChevronLeft />
            </Button>
            <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => setCurrentDate(new Date())}>
              Aujourd&apos;hui
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => setCurrentDate(addWeeks(currentDate, 1))}
              aria-label="Semaine suivante"
            >
              <ChevronRight />
            </Button>
          </div>

          <Button onClick={() => handleNewAppointment()} aria-label="Nouveau rendez-vous">
            <Plus /> RDV
          </Button>

          <div className="order-2 grid w-full grid-cols-6 gap-1 md:w-auto md:flex md:flex-1">
            {[
              { label: 'Créneaux', title: 'Créneaux récurrents', icon: Clock, onClick: () => setShowRecurringSlots(true) },
              { label: 'Dispos', title: 'Disponibilités', icon: CalendarCheck, pressed: showAvailability, onClick: () => setShowAvailability(!showAvailability) },
              { label: 'Absences', title: 'Indisponibilités', icon: Ban, pressed: showUnavailability, onClick: () => setShowUnavailability(!showUnavailability) },
              { label: 'Rappels', title: 'Rappels patients', icon: Bell, onClick: () => setShowReminders(true) },
              { label: 'Google', title: 'Google Calendar', icon: Calendar, onClick: () => setShowGoogleSync(true) },
              { label: 'Vidéo', title: 'Planifier une téléconsultation', icon: Video, onClick: () => setShowTeleconsultation(true) },
            ].map(({ label, title, icon: Icon, pressed, onClick }) => (
              <button
                key={title}
                type="button"
                title={title}
                aria-label={title}
                aria-pressed={pressed}
                onClick={onClick}
                className={cn(
                  'flex min-h-[3.25rem] flex-col items-center justify-center gap-0.5 rounded-lg bg-secondary text-[0.7rem] font-semibold text-sidebar-foreground transition-colors md:text-xs hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:w-20 xl:w-auto xl:min-h-11 xl:flex-row xl:gap-2 xl:px-3.5 xl:text-sm',
                  pressed && 'bg-primary text-primary-foreground hover:bg-primary'
                )}
              >
                <Icon className="h-5 w-5" /> {label}
              </button>
            ))}
          </div>

          <div className="order-3 grid w-full grid-cols-2 gap-2 lg:flex lg:w-auto">
            <Select value={filterPraticien} onValueChange={setFilterPraticien}>
              <SelectTrigger className="px-3 text-sm sm:px-4 sm:text-base lg:w-[13.5rem]" aria-label="Filtrer par praticien">
                <SelectValue placeholder="Praticien" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous les praticiens</SelectItem>
                {praticiens.map(user => (
                  <SelectItem key={user.email} value={user.email}>
                    {user.full_name || user.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger className="px-3 text-sm sm:px-4 sm:text-base lg:w-44" aria-label="Filtrer par statut">
                <SelectValue placeholder="Statut" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous les statuts</SelectItem>
                <SelectItem value="Planifié">Planifié</SelectItem>
                <SelectItem value="Confirmé">Confirmé</SelectItem>
                <SelectItem value="En cours">En cours</SelectItem>
                <SelectItem value="Terminé">Terminé</SelectItem>
                <SelectItem value="Annulé">Annulé</SelectItem>
                <SelectItem value="Report">Reporté</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {showUnavailability && (
          <Card className="flex-shrink-0 mb-2 max-h-[40vh] overflow-y-auto">
            <CardContent className="p-3">
              <UnavailabilityManager />
            </CardContent>
          </Card>
        )}

        {showAvailability && (
          <div className="flex-shrink-0 mb-2 max-h-[40vh] overflow-y-auto">
            <DoctorAvailabilityView currentDate={currentDate} />
          </div>
        )}

        {/* Calendrier - prend tout l'espace restant */}
        <div className="flex-1 min-h-0 overflow-hidden md:overflow-hidden">
              {isLoading ? (
                <div className="flex items-center justify-center h-full w-full">
                  <Loader2 className="w-12 h-12 animate-spin text-primary" />
                </div>
              ) : isError ? (
                <div role="alert" className="flex flex-col items-center justify-center gap-3 h-full w-full text-muted-foreground">
                  <p>Impossible de charger l'agenda.</p>
                  <Button variant="outline" size="sm" onClick={() => refetch()}>Réessayer</Button>
                </div>
              ) : (
                <WeeklyCalendar
                  currentDate={currentDate}
                  onSelectDay={setCurrentDate}
                  rendezVous={filteredRendezVous}
                  patients={agendaData?.patients || []}
                  slots={filteredSlots}
                  onNewAppointment={handleNewAppointment}
                  onEditAppointment={handleEditAppointment}
                  onCancelAppointment={handleCancelAppointment}
                  onRestoreAppointment={handleRestoreAppointment}
                  canConsult={canConsult}
                />
              )}
        </div>

        <AnimatePresence>
          {showForm && (
            <motion.div
              initial={{ opacity: 0, y: 50 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 50 }}
              className="fixed inset-0 bg-blue-950/60 z-50 flex items-center justify-center p-4"
              onClick={() => setShowForm(false)}
            >
              <motion.div 
                role="dialog"
                aria-modal="true"
                aria-label={editingAppointment ? 'Modifier le rendez-vous' : 'Nouveau rendez-vous'}
                className="bg-card rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.95 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0.95 }}
              >
                  <AppointmentForm
                    appointment={editingAppointment}
                    patients={agendaData?.patients || []}
                    selectedSlot={selectedSlot}
                    praticiens={praticiens}
                    praticienParDefaut={praticienParDefaut}
                    rendezVous={agendaData?.rendezVous || []}
                    slots={agendaData?.slots || []}
                    onSave={handleSaveAppointment}
                    onCancel={() => {
                      setShowForm(false);
                      setEditingAppointment(null);
                      setSelectedSlot(null);
                    }}
                  />
              </motion.div>
            </motion.div>
          )}

          {showRecurringSlots && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-blue-950/60 z-50 flex items-center justify-center p-4 sm:p-6"
              onClick={() => setShowRecurringSlots(false)}
            >
              <motion.div 
                className="w-full max-w-2xl max-h-[90vh] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.95 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0.95 }}
              >
                <RecurringSlotManager 
                  praticien={praticiens.find(p => p.email === praticienCreneaux)?.full_name || praticienCreneaux}
                  onSave={handleSaveRecurringSlots}
                  onClose={() => setShowRecurringSlots(false)}
                />
              </motion.div>
            </motion.div>
          )}

          {showReminders && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-blue-950/60 z-50 flex items-center justify-center p-4 sm:p-6"
              onClick={() => setShowReminders(false)}
            >
              <motion.div 
                className="w-full max-w-4xl max-h-[85vh] overflow-y-auto rounded-xl border bg-card p-4 shadow-xl sm:p-6"
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.95 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0.95 }}
              >
                <Tabs defaultValue="rappels">
                  <TabsList>
                    <TabsTrigger value="rappels">Rappels patients</TabsTrigger>
                    <TabsTrigger value="reglages">Réglages</TabsTrigger>
                  </TabsList>
                  <TabsContent value="rappels">
                    <PatientRemindersSystem />
                  </TabsContent>
                  <TabsContent value="reglages">
                    <ReminderSettings
                      onSave={handleSaveReminderSettings}
                    />
                  </TabsContent>
                </Tabs>
                <Button
                  variant="outline"
                  className="w-full mt-4"
                  onClick={() => setShowReminders(false)}
                >
                  Fermer
                </Button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {showTeleconsultation && (
          <TeleconsultationScheduler
            isOpen={showTeleconsultation}
            onClose={() => setShowTeleconsultation(false)}
          />
        )}

        {showGoogleSync && (
          <GoogleCalendarSync
            isOpen={showGoogleSync}
            onClose={() => setShowGoogleSync(false)}
          />
        )}
      </div>
    </DragDropContext>
  );
}