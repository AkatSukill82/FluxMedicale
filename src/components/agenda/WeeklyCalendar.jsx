import React, { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Plus, User, MoreHorizontal, Users } from "lucide-react";
import { format, addDays, setHours, startOfWeek, isToday } from "date-fns";
import { fr } from "date-fns/locale";
import { Droppable, Draggable } from "@hello-pangea/dnd";
import { cn } from "@/lib/utils";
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
    'Urgence': 'bg-red-100 text-red-900 border-red-600',
    'Téléconsultation': 'bg-blue-100 text-blue-900 border-blue-500',
    'Contrôle': 'bg-purple-100 text-purple-900 border-purple-500',
    'Vaccination': 'bg-teal-100 text-teal-900 border-teal-500',
    'Bilan': 'bg-indigo-100 text-indigo-900 border-indigo-500',
    'Consultation': statut === 'Confirmé' ? 'bg-green-100 text-green-900 border-green-500' : 'bg-orange-100 text-orange-900 border-orange-500'
  };
  return styles[type] || styles['Consultation'];
};

const AppointmentCard = ({ rdv, patientName, onEdit, onCancel, onDelete }) => {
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
        'p-2 rounded-lg text-xs cursor-pointer transition-all duration-200 hover:shadow-lg hover:scale-105 border-l-4',
        getAppointmentStyle(rdv.type_consultation, rdv.statut),
        estAnnule && 'opacity-60 line-through'
      )}>
        <div className="flex items-center justify-between font-medium">
          <span>{rdv.heure_debut}{rdv.heure_fin ? ` - ${rdv.heure_fin}` : ''}</span>
          <MoreHorizontal className="w-4 h-4 opacity-50" />
        </div>
        <div className="flex items-center gap-1.5 mt-1.5 font-semibold">
          <User className="w-3 h-3 flex-shrink-0" />
          <span className="truncate">{patientName}</span>
        </div>
        {rdv.medecin_assigne && (
          <div className="flex items-center gap-1 mt-1 text-[10px] text-blue-700">
            <Users className="w-2.5 h-2.5" />
            <span className="truncate">{rdv.medecin_assigne.split('@')[0]}</span>
          </div>
        )}
        {rdv.type_consultation === 'Urgence' && (
          <div className="mt-1 text-[10px] font-bold uppercase">🚨 Urgent</div>
        )}
      </div>
    </PopoverTrigger>
    <PopoverContent className="w-64" side="right" align="start">
      <div className="space-y-3 text-sm">
        <h4 className="font-semibold">{patientName}</h4>
        <div className="text-muted-foreground">
          <p><strong>Heure :</strong> {rdv.heure_debut}{rdv.heure_fin ? ` - ${rdv.heure_fin}` : ''}</p>
          <p><strong>Type :</strong> {rdv.type_consultation}</p>
          <p><strong>Statut :</strong> {rdv.statut === 'Report' ? 'Reporté' : (rdv.statut || 'Planifié')}</p>
          {rdv.medecin_assigne && <p><strong>Médecin :</strong> {rdv.medecin_assigne.split('@')[0]}</p>}
          {rdv.motif && <p><strong>Motif :</strong> {rdv.motif}</p>}
          {!rdv.patient_id && rdv.patient_telephone && <p><strong>Téléphone :</strong> {rdv.patient_telephone}</p>}
          {!rdv.patient_id && <p className="text-xs mt-1">Réservation non liée à un dossier patient</p>}
        </div>
        <div className="flex gap-2">
          <Button size="sm" className="flex-1" onClick={() => onEdit(rdv)}>Modifier</Button>
          {estAnnule ? (
            <Button size="sm" variant="destructive" className="flex-1" onClick={() => onDelete(rdv.id)}>Supprimer</Button>
          ) : (
            <Button size="sm" variant="destructive" className="flex-1" onClick={() => onCancel(rdv.id)}>Annuler le RDV</Button>
          )}
        </div>
      </div>
    </PopoverContent>
  </Popover>
  );
};

export default function WeeklyCalendar({ 
  currentDate, 
  rendezVous, 
  patients, 
  slots,
  onNewAppointment, 
  onEditAppointment,
  onCancelAppointment,
  onDeleteAppointment,
}) {
  const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 });
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  // Regroupe les rendez-vous par jour et par heure de début.
  const rdvParCase = new Map();
  const joursAffiches = new Set(days.map(day => format(day, 'yyyy-MM-dd')));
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
    <Card className="shadow-lg border-0 bg-card h-full flex flex-col">
      {/* Container principal - pleine hauteur sur desktop/tablet, scrollable sur mobile */}
      <div className="flex-1 overflow-auto">
        <div className="grid grid-cols-[auto_repeat(7,minmax(100px,1fr))] min-w-[800px] md:min-w-0 h-full md:h-full">
          {/* En-tête vide */}
          <div className="sticky top-0 bg-card border-b p-2 md:p-3 z-10"></div>
          
          {/* En-têtes des jours */}
          {days.map((day) => (
            <div 
              key={day.toISOString()} 
              className={cn("sticky top-0 bg-card border-b p-2 md:p-3 z-10 text-center", isToday(day) && "bg-primary/10")}
            >
              <div className={cn("font-semibold uppercase text-[10px] md:text-xs", isToday(day) ? 'text-primary' : 'text-muted-foreground')}>
                {format(day, 'EEE', { locale: fr })}
              </div>
              <div className={cn("text-lg md:text-xl font-bold", isToday(day) ? 'text-primary' : 'text-foreground')}>
                {format(day, 'd')}
              </div>
            </div>
          ))}

          {/* Grille horaire */}
          {hours.map((hour) => (
            <React.Fragment key={hour}>
              {/* Colonne des heures */}
              <div className="p-1 md:p-2 border-r text-center bg-muted/30 font-medium text-muted-foreground text-[10px] md:text-xs sticky left-0 flex items-center justify-center">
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
                          "p-0.5 md:p-1 border-b border-r relative group",
                          snapshot.isDraggingOver && "bg-primary/10 ring-2 ring-primary",
                          estBloquee && "bg-slate-200"
                        )}
                        title={estBloquee ? `Indisponible${medecinsBloques ? ` : ${medecinsBloques}` : ''}` : undefined}
                      >
                        {estBloquee && appointmentsInSlot.length === 0 && (
                          <div className="absolute inset-0 flex items-center justify-center text-[10px] text-slate-600 font-semibold pointer-events-none">
                            Indisponible
                          </div>
                        )}
                          <>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="absolute top-0 right-0 w-5 h-5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity z-10"
                              onClick={() => onNewAppointment(dayString, `${hour}:00`)}
                              aria-label={`Nouveau rendez-vous le ${format(day, 'd MMMM', { locale: fr })} à ${hour}h`}
                            >
                              <Plus className="w-3 h-3" />
                            </Button>

                            <div className="space-y-0.5">
                              {appointmentsInSlot.map((rdv, index) => (
                                <Draggable key={rdv.id} draggableId={rdv.id} index={index}>
                                  {(provided, snapshot) => (
                                    <div
                                      ref={provided.innerRef}
                                      {...provided.draggableProps}
                                      {...provided.dragHandleProps}
                                      style={{ ...provided.draggableProps.style }}
                                      className={cn(snapshot.isDragging && "shadow-2xl scale-105")}
                                    >
                                      <AppointmentCard 
                                        rdv={rdv} 
                                        patientName={getRdvPatientName(rdv, patients)} 
                                        onEdit={onEditAppointment}
                                        onCancel={onCancelAppointment}
                                        onDelete={onDeleteAppointment}
                                      />
                                    </div>
                                  )}
                                </Draggable>
                              ))}
                            </div>
                          </>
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
    </Card>
  );
}