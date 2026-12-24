import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { CalendarX, FolderOpen, Pencil, Plus, RotateCcw, Stethoscope, Users } from "lucide-react";
import { format, addDays, setHours, startOfWeek, isSameDay, isToday, isWeekend } from "date-fns";
import { fr } from "date-fns/locale";
import { Droppable, Draggable } from "@hello-pangea/dnd";
import { cn } from "@/lib/utils";
import { createPageUrl } from "@/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { getRdvPatientName, heureEnMinutes, intervalleCreneau, seChevauchent } from "./agendaUtils";

// Plage affichée par défaut ; élargie si un rendez-vous de la semaine en sort.
const PREMIERE_HEURE = 8;
const DERNIERE_HEURE = 19;

const getAppointmentStyle = (type, statut) => {
  const styles = {
    'Urgence': 'bg-red-600 text-white',
    'Téléconsultation': 'bg-sky-200 text-sky-950',
    'Contrôle': 'bg-purple-200 text-purple-950',
    'Vaccination': 'bg-green-200 text-green-950',
    'Bilan': 'bg-amber-200 text-amber-950',
    'Consultation': statut === 'Confirmé' ? 'bg-blue-200 text-blue-950' : 'bg-orange-200 text-orange-950'
  };
  return styles[type] || styles['Consultation'];
};

const AppointmentCard = ({ rdv, patientName, onEdit, onCancel, onRestore, canConsult }) => {
  const estAnnule = rdv.statut === 'Annulé';
  return (
  <Popover>
    <PopoverTrigger asChild>
      <div
        role="button"
        tabIndex={0}
        aria-label={`${rdv.heure_debut}, ${patientName}, ${rdv.type_consultation}${estAnnule ? ', annulé' : ''}`}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.click();
          }
        }}
        className={cn(
        'relative z-10 cursor-pointer rounded-md px-2 py-1 text-sm leading-tight transition-shadow hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:px-2.5 lg:py-1.5',
        getAppointmentStyle(rdv.type_consultation, rdv.statut),
        estAnnule && 'opacity-60 line-through'
      )}>
        <span className="tabular block text-xs font-extrabold">{rdv.heure_debut}<span className="hidden xl:inline">{rdv.heure_fin ? ` - ${rdv.heure_fin}` : ''}</span></span>
        <span className="block font-bold [overflow-wrap:anywhere]">{patientName}</span>
        {rdv.medecin_assigne && (
          <span className="mt-0.5 hidden items-center gap-1 text-xs xl:flex">
            <Users className="h-4 w-4 shrink-0" />
            <span className="[overflow-wrap:anywhere]">{rdv.medecin_assigne.split('@')[0]}</span>
          </span>
        )}
        {rdv.type_consultation === 'Urgence' && <span className="block text-xs font-extrabold">Urgent</span>}
      </div>
    </PopoverTrigger>
    <PopoverContent className="w-72" side="right" align="start">
      <div className="space-y-3 text-sm">
        <h4 className="text-lg font-bold">{patientName}</h4>
        {rdv.patient_id && (
          <div className="grid gap-2">
            <Button asChild>
              <Link to={createPageUrl(`Patients?patient=${rdv.patient_id}`)}><FolderOpen /> Ouvrir le dossier</Link>
            </Button>
            {canConsult && !estAnnule && (
              <Button asChild variant="outline">
                <Link to={createPageUrl(`Patients?patient=${rdv.patient_id}&action=consultation`)}>
                  <Stethoscope /> Commencer la consultation
                </Link>
              </Button>
            )}
          </div>
        )}
        <div className="text-muted-foreground">
          <p><strong>Heure :</strong> {rdv.heure_debut}{rdv.heure_fin ? ` - ${rdv.heure_fin}` : ''}</p>
          <p><strong>Type :</strong> {rdv.type_consultation}</p>
          <p><strong>Statut :</strong> {rdv.statut === 'Report' ? 'Reporté' : (rdv.statut || 'Planifié')}</p>
          {rdv.medecin_assigne && <p><strong>Médecin :</strong> {rdv.medecin_assigne.split('@')[0]}</p>}
          {rdv.motif && <p><strong>Motif :</strong> {rdv.motif}</p>}
          {!rdv.patient_id && rdv.patient_telephone && <p><strong>Téléphone :</strong> {rdv.patient_telephone}</p>}
          {!rdv.patient_id && <p className="mt-1">Réservation non liée à un dossier : choisissez le patient avec « Modifier ».</p>}
        </div>
        <div className="grid gap-2">
          <Button variant="outline" onClick={() => onEdit(rdv)}><Pencil /> Modifier</Button>
          {estAnnule ? (
            <Button variant="outline" onClick={() => onRestore(rdv)}><RotateCcw /> Rétablir</Button>
          ) : (
            <Button variant="outline" className="text-red-700" onClick={() => onCancel(rdv.id)}><CalendarX /> Annuler le rendez-vous</Button>
          )}
        </div>
      </div>
    </PopoverContent>
  </Popover>
  );
};

export default function WeeklyCalendar({ 
  currentDate, 
  onSelectDay,
  rendezVous, 
  patients, 
  slots,
  onNewAppointment, 
  onEditAppointment,
  onCancelAppointment,
  onRestoreAppointment,
  canConsult = false,
}) {
  const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 });
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  // Sur téléphone, un jour à la fois, en pleine largeur : les noms restent lisibles.
  const isPhone = useIsMobile();
  const days = isPhone ? weekDays.filter(day => isSameDay(day, currentDate)) : weekDays;

  // Regroupe les rendez-vous par jour et par heure de début.
  const rdvParCase = new Map();
  const rdvParJour = new Map();
  const joursAffiches = new Set(weekDays.map(day => format(day, 'yyyy-MM-dd')));
  let premiereHeure = PREMIERE_HEURE;
  let derniereHeure = DERNIERE_HEURE;
  rendezVous.forEach(rdv => {
    const minutes = heureEnMinutes(rdv.heure_debut);
    if (minutes === null || !joursAffiches.has(rdv.date)) return;
    const heure = Math.floor(minutes / 60);
    premiereHeure = Math.min(premiereHeure, heure);
    derniereHeure = Math.max(derniereHeure, heure);
    const cle = `${rdv.date}-${heure}`;
    if (!rdvParCase.has(cle)) rdvParCase.set(cle, []);
    rdvParCase.get(cle).push(rdv);
    rdvParJour.set(rdv.date, (rdvParJour.get(rdv.date) || 0) + 1);
  });
  rdvParCase.forEach(liste =>
    liste.sort((a, b) => heureEnMinutes(a.heure_debut) - heureEnMinutes(b.heure_debut))
  );
  const hours = Array.from(
    { length: derniereHeure - premiereHeure + 1 },
    (_, i) => String(i + premiereHeure).padStart(2, '0')
  );

  const blocages = useMemo(
    () => (slots || [])
      .filter(s => s.type === 'Bloque')
      .map(s => ({ ...intervalleCreneau(s), medecin: s.medecin_email }))
      .filter(b => b.debut),
    [slots]
  );

  return (
    <div className="flex h-full flex-col">
      {isPhone && (
        <div className="mb-2 grid shrink-0 grid-cols-7 gap-1" role="group" aria-label="Jour affiché">
          {weekDays.map((day) => {
            const selected = isSameDay(day, currentDate);
            const count = rdvParJour.get(format(day, 'yyyy-MM-dd')) || 0;
            return (
              <button
                key={day.toISOString()}
                type="button"
                aria-pressed={selected}
                aria-label={`${format(day, 'EEEE d MMMM', { locale: fr })}, ${count} rendez-vous`}
                onClick={() => onSelectDay(day)}
                className={cn(
                  'flex flex-col items-center rounded-lg bg-secondary py-1.5 text-xs font-semibold',
                  isToday(day) && 'bg-amber-200 text-amber-950',
                  selected && 'bg-primary text-primary-foreground'
                )}
              >
                {format(day, 'EEEEEE', { locale: fr })}
                <span className="text-lg font-extrabold leading-tight">{format(day, 'd')}</span>
                <span className={cn('tabular', count === 0 && 'invisible')}>{count} rdv</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-auto rounded-xl border">
        <div
          className="grid min-h-full"
          style={{
            // Un week-end sans rendez-vous laisse sa place aux jours ouvrés.
            gridTemplateColumns: `3rem ${days.map(day => (!isPhone && isWeekend(day) && !rdvParJour.get(format(day, 'yyyy-MM-dd')) ? 'minmax(0,.55fr)' : 'minmax(0,1fr)')).join(' ')}`,
            gridTemplateRows: `${isPhone ? '' : 'auto '}repeat(${hours.length}, minmax(2.75rem, auto))`,
          }}
        >
          {!isPhone && <div className="sticky top-0 z-20 border-b bg-card" />}

          {!isPhone && days.map((day) => (
            <div
              key={day.toISOString()}
              className={cn('sticky top-0 z-20 flex flex-wrap items-baseline justify-center gap-x-1.5 border-b bg-card px-1 py-2 text-muted-foreground', isToday(day) && 'bg-primary text-primary-foreground')}
            >
              <span className="text-sm font-bold">{format(day, 'EEE', { locale: fr })}</span>
              <span className={cn('text-xl font-extrabold', !isToday(day) && 'text-foreground')}>{format(day, 'd')}</span>
            </div>
          ))}

          {/* Grille horaire */}
          {hours.map((hour) => (
            <React.Fragment key={hour}>
              {/* Colonne des heures */}
              <div className="tabular flex justify-center border-b border-r bg-secondary pt-1 text-sm font-bold text-sidebar-foreground">
                {hour}h
              </div>
              
              {days.map((day) => {
                const dayString = format(day, 'yyyy-MM-dd');
                const dayHourId = `day-${format(day, 'yyyyMMdd')}-${hour}`;

                const appointmentsInSlot = rdvParCase.get(`${dayString}-${Number(hour)}`) || [];

                // Une indisponibilité peut couvrir plusieurs heures ou plusieurs jours.
                const casePlage = { debut: setHours(day, Number(hour)), fin: setHours(day, Number(hour) + 1) };
                const blocagesCase = blocages.filter(b => seChevauchent(b, casePlage));
                const estBloquee = blocagesCase.length > 0;
                const medecinsBloques = [...new Set(blocagesCase.map(b => b.medecin?.split('@')[0]).filter(Boolean))].join(', ');

                return (
                  <Droppable key={dayHourId} droppableId={dayHourId}>
                    {(provided, snapshot) => (
                      <div
                        ref={provided.innerRef}
                        {...provided.droppableProps}
                        className={cn(
                          "relative border-b border-r p-1 last:border-r-0",
                          isToday(day) && "bg-blue-50",
                          snapshot.isDraggingOver && "bg-primary/10 ring-2 ring-primary",
                          estBloquee && "bg-slate-200"
                        )}
                        title={estBloquee ? `Indisponible${medecinsBloques ? ` : ${medecinsBloques}` : ''}` : undefined}
                      >
                        {estBloquee && appointmentsInSlot.length === 0 && (
                          <div className="absolute inset-0 flex items-center justify-center overflow-hidden text-xs font-semibold text-slate-600 pointer-events-none">
                            Indisponible
                          </div>
                        )}
                        {/* Toute la case sert à créer un rendez-vous ; le « + » reste visible au doigt. */}
                        <button
                          type="button"
                          className="absolute inset-0 flex items-end justify-center text-primary opacity-0 transition-opacity hover:bg-primary/5 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [@media(pointer:coarse)]:opacity-40"
                          onClick={() => onNewAppointment(dayString, `${hour}:00`)}
                          aria-label={`Nouveau rendez-vous le ${format(day, 'd MMMM', { locale: fr })} à ${hour}h`}
                        >
                          {!(estBloquee && appointmentsInSlot.length === 0) && <Plus className={cn('h-4 w-4', appointmentsInSlot.length === 0 && 'mb-auto mt-auto')} />}
                        </button>

                        <div className={cn('space-y-1', appointmentsInSlot.length > 0 && 'pb-4')}>
                          {appointmentsInSlot.map((rdv, index) => (
                            <Draggable key={rdv.id} draggableId={rdv.id} index={index}>
                              {(provided, snapshot) => (
                                <div
                                  ref={provided.innerRef}
                                  {...provided.draggableProps}
                                  {...provided.dragHandleProps}
                                  style={{ ...provided.draggableProps.style }}
                                  className={cn(snapshot.isDragging && "shadow-2xl")}
                                >
                                  <AppointmentCard 
                                    rdv={rdv} 
                                    patientName={getRdvPatientName(rdv, patients)} 
                                    onEdit={onEditAppointment}
                                    onCancel={onCancelAppointment}
                                    onRestore={onRestoreAppointment}
                                    canConsult={canConsult}
                                  />
                                </div>
                              )}
                            </Draggable>
                          ))}
                        </div>
                        {provided.placeholder}
                      </div>
                    )}
                  </Droppable>
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}