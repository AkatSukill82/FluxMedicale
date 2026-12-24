import React, { useState, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Phone,
  Plus,
  Calendar as CalendarIcon,
  Clock,
  MapPin,
  AlertTriangle,
  CheckCircle,
  PhoneCall,
  Home,
  Building,
  Ambulance,
  History,
  Users,
  Search,
  Filter,
  ChevronLeft,
  ChevronRight,
  BarChart3,
  TrendingUp,
  X
} from 'lucide-react';
import { format, isToday, startOfMonth, endOfMonth, eachDayOfInterval, isSameMonth, isSameDay, addMonths, subDays, subMonths, getDay, startOfDay, endOfDay, isValid } from 'date-fns';
import { dateLocale, SHORT_DAY } from '@/i18n/dateLocale';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { handleError } from '../utils/ErrorHandler';

const GARDE_TYPES = {
  semaine_nuit: { label: 'Semaine nuit', court: 'Nuit', color: 'bg-blue-100 text-blue-700', hours: '20h-8h' },
  weekend_jour: { label: 'Weekend jour', court: 'W-E jour', color: 'bg-orange-100 text-orange-700', hours: '8h-20h' },
  weekend_nuit: { label: 'Weekend nuit', court: 'W-E nuit', color: 'bg-purple-100 text-purple-700', hours: '20h-8h' },
  jour_ferie: { label: 'Jour férié', court: 'Férié', color: 'bg-red-100 text-red-700', hours: '8h-8h' },
  '1733': { label: 'Garde 1733', court: '1733', color: 'bg-green-100 text-green-700', hours: 'Variable' }
};

const URGENCE_LEVELS = {
  faible: { label: 'Faible', color: 'bg-green-100 text-green-700', icon: CheckCircle },
  moyenne: { label: 'Moyenne', color: 'bg-yellow-100 text-yellow-700', icon: Clock },
  haute: { label: 'Haute', color: 'bg-orange-100 text-orange-700', icon: AlertTriangle },
  vitale: { label: 'Vitale', color: 'bg-red-100 text-red-700', icon: Ambulance }
};

const TYPE_INCONNU = { label: 'Garde', court: 'Garde', color: 'bg-slate-100 text-slate-700', hours: '' };
const typeGarde = (garde) => GARDE_TYPES[garde?.type_garde] || TYPE_INCONNU;

// Une garde annulée ou reprise par un confrère n'est plus à assurer.
const estActive = (garde) => !['annulee', 'remplacee'].includes(garde.status);

const formatDate = (valeur, modele) => {
  const date = new Date(valeur || NaN);
  return isValid(date) ? format(date, modele, { locale: dateLocale }) : '--';
};

/** Une garde de nuit ou de week-end couvre plusieurs jours du calendrier. */
const couvreLeJour = (garde, jour) =>
  new Date(garde.date_debut) <= endOfDay(jour) && new Date(garde.date_fin) > startOfDay(jour);

const debutPeriode = (periode) => {
  const maintenant = new Date();
  switch (periode) {
    case 'week': return subDays(maintenant, 7);
    case 'month': return subDays(maintenant, 30);
    case 'quarter': return subMonths(maintenant, 3);
    case 'year': return subMonths(maintenant, 12);
    default: return null;
  }
};

export default function GardeManager() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('planning');
  const [showNewGarde, setShowNewGarde] = useState(false);
  const [showNewAppel, setShowNewAppel] = useState(false);
  const [selectedGarde, setSelectedGarde] = useState(null);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [calendarMonth, setCalendarMonth] = useState(new Date());
  const [searchHistorique, setSearchHistorique] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [filterPeriod, setFilterPeriod] = useState('all');

  const [newGarde, setNewGarde] = useState({
    type_garde: 'semaine_nuit',
    date_debut: '',
    date_fin: '',
    zone_garde: '',
    cercle_nom: ''
  });

  const [newAppel, setNewAppel] = useState({
    patient_nom: '',
    motif: '',
    urgence_level: 'moyenne',
    action: 'conseil_tel',
    notes: ''
  });

  // Charger l'utilisateur courant
  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });

  // Charger les gardes
  const { data: gardes = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['gardes'],
    queryFn: () => base44.entities.GardeService.list('-date_debut')
  });

  const finAvantDebut = !!newGarde.date_debut && !!newGarde.date_fin
    && new Date(newGarde.date_fin) <= new Date(newGarde.date_debut);

  // Créer une garde
  const createGardeMutation = useMutation({
    mutationFn: async (data) => {
      return base44.entities.GardeService.create({
        type_garde: data.type_garde,
        // Le champ datetime-local est en heure locale : on enregistre l'instant exact.
        date_debut: new Date(data.date_debut).toISOString(),
        date_fin: new Date(data.date_fin).toISOString(),
        zone_garde: data.zone_garde.trim() || undefined,
        cercle_nom: data.cercle_nom.trim() || undefined,
        medecin_email: currentUser.email,
        medecin_nom: currentUser.full_name || undefined,
        medecin_nihii: currentUser.numero_inami || undefined,
        medecin_telephone: currentUser.telephone_cabinet || undefined,
        status: 'planifiee'
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['gardes'] });
      toast.success('Garde planifiée');
      setShowNewGarde(false);
      setNewGarde({ type_garde: 'semaine_nuit', date_debut: '', date_fin: '', zone_garde: '', cercle_nom: '' });
    },
    onError: (error) => handleError(error, "La garde n'a pas été planifiée")
  });

  const annulerGardeMutation = useMutation({
    mutationFn: (gardeId) => base44.entities.GardeService.update(gardeId, { status: 'annulee' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['gardes'] });
      toast.success('Garde annulée');
    },
    onError: (error) => handleError(error, "La garde n'a pas été annulée")
  });

  // Ajouter un appel
  const addAppelMutation = useMutation({
    mutationFn: async ({ gardeId, appel }) => {
      // Relecture : la liste en mémoire peut dater, et l'écriture remplace tous les appels.
      const garde = await base44.entities.GardeService.get(gardeId);
      const newAppels = [...(garde.appels || []), {
        ...appel,
        heure: new Date().toISOString()
      }];
      
      const updates = {
        appels: newAppels,
        nb_appels: newAppels.length
      };
      
      if (appel.action === 'visite') updates.nb_visites = (garde.nb_visites || 0) + 1;
      if (appel.action === 'consultation') updates.nb_consultations = (garde.nb_consultations || 0) + 1;
      
      return base44.entities.GardeService.update(gardeId, updates);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['gardes'] });
      toast.success('Appel enregistré');
      setShowNewAppel(false);
      setNewAppel({ patient_nom: '', motif: '', urgence_level: 'moyenne', action: 'conseil_tel', notes: '' });
    },
    onError: (error) => handleError(error, "L'appel n'a pas été enregistré")
  });

  // Gardes en cours : la mienne passe avant celle d'un confrère.
  const gardesEnCours = gardes.filter(g => {
    const now = new Date();
    return new Date(g.date_debut) <= now && new Date(g.date_fin) >= now && estActive(g);
  });
  const estAMoi = (g) => !!currentUser?.email && [g.medecin_email, g.remplacant_email].includes(currentUser.email);
  const gardeEnCours = gardesEnCours.find(estAMoi) || gardesEnCours[0];

  // Prochaines gardes, la plus proche en premier
  const prochainesGardes = gardes
    .filter(g => new Date(g.date_debut) > new Date() && (g.status || 'planifiee') === 'planifiee')
    .sort((a, b) => new Date(a.date_debut) - new Date(b.date_debut))
    .slice(0, 4);

  // Gardes passées avec filtres
  const gardesPassees = useMemo(() => {
    let filtered = gardes.filter(g => new Date(g.date_fin) < new Date() && estActive(g));
    
    // Filtre par recherche
    if (searchHistorique) {
      const search = searchHistorique.toLowerCase();
      filtered = filtered.filter(g => 
        g.zone_garde?.toLowerCase().includes(search) ||
        g.cercle_nom?.toLowerCase().includes(search) ||
        g.appels?.some(a => a.patient_nom?.toLowerCase().includes(search) || a.motif?.toLowerCase().includes(search))
      );
    }
    
    // Filtre par type
    if (filterType !== 'all') {
      filtered = filtered.filter(g => g.type_garde === filterType);
    }
    
    // Filtre par période
    const startDate = debutPeriode(filterPeriod);
    if (startDate) filtered = filtered.filter(g => new Date(g.date_debut) >= startDate);
    
    return filtered;
  }, [gardes, searchHistorique, filterType, filterPeriod]);

  // Statistiques filtrées
  const statsFiltered = useMemo(() => {
    // Gardes réellement commencées : les futures fausseraient les moyennes par garde.
    let filtered = gardes.filter(g => new Date(g.date_debut) <= new Date() && estActive(g));
    
    const startDate = debutPeriode(filterPeriod);
    if (startDate) filtered = filtered.filter(g => new Date(g.date_debut) >= startDate);
    
    if (filterType !== 'all') {
      filtered = filtered.filter(g => g.type_garde === filterType);
    }
    
    return {
      total: filtered.length,
      appels: filtered.reduce((sum, g) => sum + (g.nb_appels || 0), 0),
      visites: filtered.reduce((sum, g) => sum + (g.nb_visites || 0), 0),
      consultations: filtered.reduce((sum, g) => sum + (g.nb_consultations || 0), 0),
      byType: Object.entries(GARDE_TYPES).map(([key, val]) => ({
        type: key,
        label: val.label,
        count: filtered.filter(g => g.type_garde === key).length,
        color: val.color
      })),
      byUrgence: Object.entries(URGENCE_LEVELS).map(([key, val]) => ({
        level: key,
        label: val.label,
        count: filtered.reduce((sum, g) => sum + (g.appels?.filter(a => a.urgence_level === key).length || 0), 0),
        color: val.color
      }))
    };
  }, [gardes, filterType, filterPeriod]);

  // Jours du calendrier avec gardes
  const calendarDays = useMemo(() => {
    const start = startOfMonth(calendarMonth);
    const end = endOfMonth(calendarMonth);
    const days = eachDayOfInterval({ start, end });
    
    // Ajouter les jours du mois précédent pour compléter la première semaine
    const firstDayOfWeek = getDay(start);
    const daysToAddBefore = firstDayOfWeek === 0 ? 6 : firstDayOfWeek - 1;
    for (let i = daysToAddBefore; i > 0; i--) {
      const day = new Date(start);
      day.setDate(day.getDate() - i);
      days.unshift(day);
    }
    
    // Ajouter les jours du mois suivant pour compléter la dernière semaine
    const lastDayOfWeek = getDay(end);
    const daysToAddAfter = lastDayOfWeek === 0 ? 0 : 7 - lastDayOfWeek;
    for (let i = 1; i <= daysToAddAfter; i++) {
      const day = new Date(end);
      day.setDate(day.getDate() + i);
      days.push(day);
    }
    
    return days.map(day => {
      const dayGardes = gardes.filter(g => estActive(g) && couvreLeJour(g, day));
      const dayAppels = dayGardes.reduce(
        (sum, g) => sum + (g.appels?.filter(a => isSameDay(new Date(a.heure), day)).length || 0), 0
      );
      return { date: day, gardes: dayGardes, appels: dayAppels };
    });
  }, [calendarMonth, gardes]);

  // Garde sélectionnée pour affichage détaillé
  const selectedDayGardes = useMemo(() => {
    return gardes.filter(g => estActive(g) && couvreLeJour(g, selectedDate));
  }, [gardes, selectedDate]);

  if (isError) {
    return (
      <div role="alert" className="text-center py-12 space-y-4">
        <p className="text-muted-foreground">Les gardes n'ont pas pu être chargées.</p>
        <Button variant="outline" onClick={() => refetch()}>Réessayer</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Service de garde</h1>
          <p className="mt-1 text-sm text-muted-foreground">Gérez vos gardes et appels</p>
        </div>
        <Button onClick={() => setShowNewGarde(true)} disabled={!currentUser} className="bg-blue-600 hover:bg-blue-700">
          <Plus className="w-4 h-4 mr-2" />
          Planifier une garde
        </Button>
      </div>

      {/* Garde en cours */}
      {gardeEnCours && (
        <Card className="border-green-200 bg-green-50">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-3">
              <CardTitle className="text-green-800 flex items-center gap-2">
                <Phone className="w-5 h-5 animate-pulse" />
                Garde en cours
              </CardTitle>
              <Badge className={typeGarde(gardeEnCours).color}>
                {typeGarde(gardeEnCours).label}
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid md:grid-cols-4 gap-4">
              <div>
                <p className="text-sm text-green-700">Période</p>
                <p className="font-medium">
                  {formatDate(gardeEnCours.date_debut, 'dd/MM HH:mm')} - {formatDate(gardeEnCours.date_fin, 'dd/MM HH:mm')}
                </p>
                {gardeEnCours.medecin_nom && <p className="text-xs text-green-700">{gardeEnCours.medecin_nom}</p>}
              </div>
              <div>
                <p className="text-sm text-green-700">Zone</p>
                <p className="font-medium">{gardeEnCours.zone_garde || 'Non définie'}</p>
              </div>
              <div>
                <p className="text-sm text-green-700">Appels</p>
                <p className="font-medium">{gardeEnCours.nb_appels || 0} appels</p>
              </div>
              <div className="flex items-end">
                <Button 
                  onClick={() => { setSelectedGarde(gardeEnCours); setShowNewAppel(true); }}
                  className="w-full"
                >
                  <PhoneCall className="w-4 h-4 mr-2" />
                  Nouvel appel
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="planning" className="gap-2">
            <CalendarIcon className="w-4 h-4" />
            Planning
          </TabsTrigger>
          <TabsTrigger value="historique" className="gap-2">
            <History className="w-4 h-4" />
            Historique
          </TabsTrigger>
          <TabsTrigger value="statistiques" className="gap-2">
            <Users className="w-4 h-4" />
            Statistiques
          </TabsTrigger>
        </TabsList>

        <TabsContent value="planning">
          <div className="grid lg:grid-cols-3 gap-6">
            {/* Calendrier interactif */}
            <Card className="lg:col-span-2">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <CardTitle className="text-lg">Calendrier des gardes</CardTitle>
                  <div className="flex items-center gap-2">
                    {isLoading && <span className="text-xs text-muted-foreground">Chargement...</span>}
                    <Button variant="outline" size="icon" aria-label="Mois précédent" onClick={() => setCalendarMonth(subMonths(calendarMonth, 1))}>
                      <ChevronLeft className="w-4 h-4" />
                    </Button>
                    <span className="font-medium min-w-[140px] text-center">
                      {format(calendarMonth, 'MMMM yyyy', { locale: dateLocale })}
                    </span>
                    <Button variant="outline" size="icon" aria-label="Mois suivant" onClick={() => setCalendarMonth(addMonths(calendarMonth, 1))}>
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {/* Jours de la semaine */}
                <div className="grid grid-cols-7 gap-1 mb-2">
                  {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(day => (
                    <div key={day} className="text-center text-xs font-medium text-muted-foreground py-2">
                      {day}
                    </div>
                  ))}
                </div>
                
                {/* Grille du calendrier */}
                <div className="grid grid-cols-7 gap-1">
                  {calendarDays.map(({ date, gardes: dayGardes, appels }) => {
                    const isCurrentMonth = isSameMonth(date, calendarMonth);
                    const isSelected = isSameDay(date, selectedDate);
                    const hasGarde = dayGardes.length > 0;
                    const isCurrentDay = isToday(date);
                    
                    return (
                      <button
                        type="button"
                        key={date.toISOString()}
                        onClick={() => setSelectedDate(date)}
                        aria-pressed={isSelected}
                        aria-label={`${format(date, 'd MMMM yyyy', { locale: dateLocale })}, ${dayGardes.length} garde(s)`}
                        className={`
                          relative flex min-h-[4.5rem] flex-col rounded-lg border p-1 text-left transition-colors md:min-h-[5.5rem] md:p-2
                          ${!isCurrentMonth ? 'opacity-40' : ''}
                          ${isSelected ? 'bg-white ring-2 ring-blue-500' : 'bg-white hover:bg-blue-50'}
                          ${isCurrentDay ? 'border-blue-400' : 'border-slate-200'}
                        `}
                      >
                        <div className={`text-xs font-medium ${isCurrentDay ? 'text-blue-600' : ''}`}>
                          {format(date, 'd')}
                        </div>
                        {hasGarde && (
                          <div className="mt-1 space-y-1">
                            {dayGardes.slice(0, 2).map(g => (
                              <div 
                                key={g.id} 
                                title={typeGarde(g).label}
                                className={`rounded-md px-1 py-0.5 text-xs font-semibold leading-tight md:px-1.5 ${typeGarde(g).color}`}
                              >
                                {typeGarde(g).court}
                              </div>
                            ))}
                            {appels > 0 && (
                              <div className="text-xs text-muted-foreground">
                                {appels} {appels > 1 ? 'appels' : 'appel'}
                              </div>
                            )}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            {/* Panneau latéral - Détails du jour sélectionné et prochaines gardes */}
            <div className="space-y-4">
              {/* Détails du jour sélectionné */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">
                    {format(selectedDate, 'EEEE d MMMM', { locale: dateLocale })}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {selectedDayGardes.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-4 text-center">Aucune garde ce jour</p>
                  ) : (
                    <div className="space-y-3">
                      {selectedDayGardes.map(garde => (
                        <div key={garde.id} className="p-3 border rounded-lg bg-slate-50">
                          <div className="flex items-center justify-between gap-3 mb-2">
                            <Badge className={typeGarde(garde).color}>
                              {typeGarde(garde).label}
                            </Badge>
                            <span className="text-xs text-muted-foreground">
                              {formatDate(garde.date_debut, 'dd/MM HH:mm')} - {formatDate(garde.date_fin, 'dd/MM HH:mm')}
                            </span>
                          </div>
                          {garde.medecin_nom && <p className="text-xs mb-2">{garde.medecin_nom}</p>}
                          {garde.zone_garde && (
                            <div className="flex items-center gap-1 text-xs text-muted-foreground mb-2">
                              <MapPin className="w-3 h-3" />
                              {garde.zone_garde}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                            <span>Appels : {garde.nb_appels || 0}</span>
                            <span>Visites : {garde.nb_visites || 0}</span>
                            <span>Consultations : {garde.nb_consultations || 0}</span>
                          </div>
                          {garde.appels?.length > 0 && (
                            <div className="mt-2 pt-2 border-t space-y-1">
                              {garde.appels.map((appel, idx) => (
                                <div key={idx} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                                  <span className="text-muted-foreground">{formatDate(appel.heure, 'HH:mm')}</span>
                                  <Badge variant="outline" className={`text-xs ${URGENCE_LEVELS[appel.urgence_level]?.color}`}>
                                    {URGENCE_LEVELS[appel.urgence_level]?.label}
                                  </Badge>
                                  <span className="truncate">{appel.patient_nom}</span>
                                </div>
                              ))}
                            </div>
                          )}
                          {new Date(garde.date_debut) > new Date() && (estAMoi(garde) || currentUser?.role === 'admin') && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="mt-2 text-red-600 hover:text-red-700"
                              disabled={annulerGardeMutation.isPending}
                              onClick={async () => {
                                if (await ask({
                                  title: 'Annuler cette garde ?',
                                  confirm: 'Annuler la garde',
                                  cancel: 'La garder',
                                  danger: true,
                                })) annulerGardeMutation.mutate(garde.id);
                              }}
                            >
                              Annuler la garde
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Prochaines gardes */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Prochaines gardes</CardTitle>
                </CardHeader>
                <CardContent>
                  {prochainesGardes.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">Aucune garde planifiée</p>
                  ) : (
                    <div className="space-y-2">
                      {prochainesGardes.map(garde => (
                        <button
                          type="button"
                          key={garde.id}
                          onClick={() => { setSelectedDate(new Date(garde.date_debut)); setCalendarMonth(new Date(garde.date_debut)); }}
                          className="w-full p-2 border rounded-lg hover:bg-slate-50 text-left transition-colors"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <Badge className={`text-xs ${typeGarde(garde).color}`}>
                              {typeGarde(garde).label}
                            </Badge>
                            <span className="text-xs text-muted-foreground">
                              {garde.medecin_nom}
                            </span>
                          </div>
                          <div className="text-xs mt-1">
                            {formatDate(garde.date_debut, `${SHORT_DAY} d MMM, HH:mm`)}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="historique">
          <Card>
            <CardHeader className="pb-4">
              <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                <CardTitle>Historique des gardes</CardTitle>
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                  {/* Barre de recherche */}
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      placeholder="Rechercher..."
                      value={searchHistorique}
                      onChange={(e) => setSearchHistorique(e.target.value)}
                      className="pl-9 w-full sm:w-[200px]"
                    />
                    {searchHistorique && (
                      <button 
                        type="button"
                        aria-label="Effacer la recherche"
                        onClick={() => setSearchHistorique('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 hover:bg-slate-100 rounded"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  
                  {/* Filtre par type */}
                  <Select value={filterType} onValueChange={setFilterType}>
                    <SelectTrigger className="w-full sm:w-[190px]">
                      <Filter className="w-4 h-4 mr-2" />
                      <SelectValue placeholder="Type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Tous les types</SelectItem>
                      {Object.entries(GARDE_TYPES).map(([key, val]) => (
                        <SelectItem key={key} value={key}>{val.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  
                  {/* Filtre par période */}
                  <Select value={filterPeriod} onValueChange={setFilterPeriod}>
                    <SelectTrigger className="w-full sm:w-[190px]">
                      <CalendarIcon className="w-4 h-4 mr-2" />
                      <SelectValue placeholder="Période" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Toutes</SelectItem>
                      <SelectItem value="week">7 derniers jours</SelectItem>
                      <SelectItem value="month">30 derniers jours</SelectItem>
                      <SelectItem value="quarter">3 derniers mois</SelectItem>
                      <SelectItem value="year">12 derniers mois</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {gardesPassees.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <History className="w-12 h-12 mx-auto mb-4 opacity-50" />
                  <p>Aucune garde trouvée</p>
                  {(searchHistorique || filterType !== 'all' || filterPeriod !== 'all') && (
                    <Button 
                      variant="link" 
                      onClick={() => { setSearchHistorique(''); setFilterType('all'); setFilterPeriod('all'); }}
                    >
                      Réinitialiser les filtres
                    </Button>
                  )}
                </div>
              ) : (
                <ScrollArea className="h-[500px]">
                  <div className="space-y-3">
                    {gardesPassees.map(garde => (
                      <div key={garde.id} className="p-4 border rounded-lg hover:bg-slate-50 transition-colors">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                          <div className="flex items-center gap-3">
                            <Badge className={typeGarde(garde).color}>
                              {typeGarde(garde).label}
                            </Badge>
                            <span className="font-medium">
                              {formatDate(garde.date_debut, 'd MMMM yyyy')}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                            <span>Appels : {garde.nb_appels || 0}</span>
                            <span>Visites : {garde.nb_visites || 0}</span>
                            <span>Consultations : {garde.nb_consultations || 0}</span>
                          </div>
                        </div>
                        
                        {garde.zone_garde && (
                          <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
                            <MapPin className="w-4 h-4" />
                            {garde.zone_garde}
                          </div>
                        )}
                        
                        {garde.appels?.length > 0 && (
                          <div className="mt-3 pt-3 border-t">
                            <p className="text-sm font-medium mb-2">Détail des appels:</p>
                            <div className="space-y-2">
                              {garde.appels.slice(0, 3).map((appel, idx) => (
                                <div key={idx} className="flex flex-wrap items-center gap-2 text-sm">
                                  <span className="text-muted-foreground">
                                    {formatDate(appel.heure, 'HH:mm')}
                                  </span>
                                  <Badge variant="outline" className={URGENCE_LEVELS[appel.urgence_level]?.color}>
                                    {URGENCE_LEVELS[appel.urgence_level]?.label}
                                  </Badge>
                                  <span className="font-medium">{appel.patient_nom}</span>
                                  <span className="text-muted-foreground truncate">- {appel.motif}</span>
                                </div>
                              ))}
                              {garde.appels.length > 3 && (
                                <p className="text-xs text-muted-foreground">
                                  +{garde.appels.length - 3} autres appels
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="statistiques" className="mt-4 space-y-6">
          {/* Filtres pour statistiques */}
          <div className="flex flex-col sm:flex-row gap-2 justify-end">
            <Select value={filterType} onValueChange={setFilterType}>
              <SelectTrigger className="w-full sm:w-[190px]">
                <Filter className="w-4 h-4 mr-2" />
                <SelectValue placeholder="Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous les types</SelectItem>
                {Object.entries(GARDE_TYPES).map(([key, val]) => (
                  <SelectItem key={key} value={key}>{val.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            
            <Select value={filterPeriod} onValueChange={setFilterPeriod}>
              <SelectTrigger className="w-full sm:w-[190px]">
                <CalendarIcon className="w-4 h-4 mr-2" />
                <SelectValue placeholder="Période" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toutes périodes</SelectItem>
                <SelectItem value="week">7 derniers jours</SelectItem>
                <SelectItem value="month">30 derniers jours</SelectItem>
                <SelectItem value="quarter">3 derniers mois</SelectItem>
                <SelectItem value="year">12 derniers mois</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Cartes statistiques principales */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardContent className="pt-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-3xl font-bold text-blue-600">{statsFiltered.total}</div>
                    <p className="text-sm text-muted-foreground">Gardes totales</p>
                  </div>
                  <div className="p-3 bg-blue-100 rounded-full">
                    <CalendarIcon className="w-6 h-6 text-blue-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-3xl font-bold text-green-600">{statsFiltered.appels}</div>
                    <p className="text-sm text-muted-foreground">Appels traités</p>
                  </div>
                  <div className="p-3 bg-green-100 rounded-full">
                    <Phone className="w-6 h-6 text-green-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-3xl font-bold text-orange-600">{statsFiltered.visites}</div>
                    <p className="text-sm text-muted-foreground">Visites domicile</p>
                  </div>
                  <div className="p-3 bg-orange-100 rounded-full">
                    <Home className="w-6 h-6 text-orange-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-3xl font-bold text-purple-600">{statsFiltered.consultations}</div>
                    <p className="text-sm text-muted-foreground">Consultations</p>
                  </div>
                  <div className="p-3 bg-purple-100 rounded-full">
                    <Building className="w-6 h-6 text-purple-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Statistiques détaillées */}
          <div className="grid md:grid-cols-2 gap-6">
            {/* Répartition par type de garde */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <BarChart3 className="w-5 h-5" />
                  Répartition par type
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {statsFiltered.byType.filter(t => t.count > 0).map(item => (
                    <div key={item.type} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Badge className={item.color}>{item.label}</Badge>
                      <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-blue-500 rounded-full transition-all"
                          style={{ width: `${statsFiltered.total > 0 ? (item.count / statsFiltered.total) * 100 : 0}%` }}
                        />
                      </div>
                      <span className="text-sm font-medium w-8 text-right">{item.count}</span>
                    </div>
                  ))}
                  {statsFiltered.byType.filter(t => t.count > 0).length === 0 && (
                    <p className="text-center text-muted-foreground py-4">Aucune donnée</p>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Répartition par niveau d'urgence */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <TrendingUp className="w-5 h-5" />
                  Appels par urgence
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {statsFiltered.byUrgence.filter(u => u.count > 0).map(item => (
                    <div key={item.level} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Badge className={item.color}>{item.label}</Badge>
                      <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-orange-500 rounded-full transition-all"
                          style={{ width: `${statsFiltered.appels > 0 ? (item.count / statsFiltered.appels) * 100 : 0}%` }}
                        />
                      </div>
                      <span className="text-sm font-medium w-8 text-right">{item.count}</span>
                    </div>
                  ))}
                  {statsFiltered.byUrgence.filter(u => u.count > 0).length === 0 && (
                    <p className="text-center text-muted-foreground py-4">Aucun appel</p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Moyenne par garde */}
          {statsFiltered.total > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Moyennes par garde</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-3 gap-4 text-center">
                  <div>
                    <div className="text-2xl font-bold text-blue-600">
                      {(statsFiltered.appels / statsFiltered.total).toFixed(1)}
                    </div>
                    <p className="text-sm text-muted-foreground">Appels / garde</p>
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-orange-600">
                      {(statsFiltered.visites / statsFiltered.total).toFixed(1)}
                    </div>
                    <p className="text-sm text-muted-foreground">Visites / garde</p>
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-purple-600">
                      {(statsFiltered.consultations / statsFiltered.total).toFixed(1)}
                    </div>
                    <p className="text-sm text-muted-foreground">Consult. / garde</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Dialog nouvelle garde */}
      <Dialog open={showNewGarde} onOpenChange={setShowNewGarde}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Planifier une garde</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            <div>
              <Label>Type de garde</Label>
              <Select value={newGarde.type_garde} onValueChange={(v) => setNewGarde({...newGarde, type_garde: v})}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(GARDE_TYPES).map(([key, val]) => (
                    <SelectItem key={key} value={key}>{val.label} ({val.hours})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="garde-debut">Début</Label>
                <Input
                  id="garde-debut"
                  type="datetime-local"
                  value={newGarde.date_debut}
                  onChange={(e) => setNewGarde({...newGarde, date_debut: e.target.value})}
                />
              </div>
              <div>
                <Label htmlFor="garde-fin">Fin</Label>
                <Input
                  id="garde-fin"
                  type="datetime-local"
                  min={newGarde.date_debut || undefined}
                  value={newGarde.date_fin}
                  onChange={(e) => setNewGarde({...newGarde, date_fin: e.target.value})}
                />
              </div>
            </div>
            {finAvantDebut && (
              <p role="alert" className="text-sm text-red-600">La fin de la garde doit être postérieure à son début.</p>
            )}
            <div>
              <Label>Zone de garde</Label>
              <Input
                placeholder="Ex: Bruxelles-Centre"
                value={newGarde.zone_garde}
                onChange={(e) => setNewGarde({...newGarde, zone_garde: e.target.value})}
              />
            </div>
            <div>
              <Label>Cercle de médecins</Label>
              <Input
                placeholder="Ex: Cercle MG Bruxelles"
                value={newGarde.cercle_nom}
                onChange={(e) => setNewGarde({...newGarde, cercle_nom: e.target.value})}
              />
            </div>
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="outline" onClick={() => setShowNewGarde(false)}>Annuler</Button>
              <Button 
                onClick={() => createGardeMutation.mutate(newGarde)}
                disabled={!newGarde.date_debut || !newGarde.date_fin || finAvantDebut || !currentUser || createGardeMutation.isPending}
              >
                {createGardeMutation.isPending ? 'Enregistrement...' : 'Planifier'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog nouvel appel */}
      <Dialog open={showNewAppel} onOpenChange={setShowNewAppel}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Enregistrer un appel</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            <div>
              <Label>Nom du patient</Label>
              <Input
                placeholder="Nom du patient"
                value={newAppel.patient_nom}
                onChange={(e) => setNewAppel({...newAppel, patient_nom: e.target.value})}
              />
            </div>
            <div>
              <Label>Motif</Label>
              <Textarea
                placeholder="Motif de l'appel"
                value={newAppel.motif}
                onChange={(e) => setNewAppel({...newAppel, motif: e.target.value})}
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label>Niveau d'urgence</Label>
                <Select value={newAppel.urgence_level} onValueChange={(v) => setNewAppel({...newAppel, urgence_level: v})}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(URGENCE_LEVELS).map(([key, val]) => (
                      <SelectItem key={key} value={key}>{val.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Action</Label>
                <Select value={newAppel.action} onValueChange={(v) => setNewAppel({...newAppel, action: v})}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="conseil_tel">Conseil téléphonique</SelectItem>
                    <SelectItem value="consultation">Consultation au cabinet</SelectItem>
                    <SelectItem value="visite">Visite à domicile</SelectItem>
                    <SelectItem value="urgences">Envoi aux urgences</SelectItem>
                    <SelectItem value="samu">Appel SAMU</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Notes</Label>
              <Textarea
                placeholder="Notes complémentaires"
                value={newAppel.notes}
                onChange={(e) => setNewAppel({...newAppel, notes: e.target.value})}
              />
            </div>
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="outline" onClick={() => setShowNewAppel(false)}>Annuler</Button>
              <Button 
                onClick={() => addAppelMutation.mutate({ gardeId: selectedGarde?.id || gardeEnCours?.id, appel: newAppel })}
                disabled={!newAppel.patient_nom.trim() || !newAppel.motif.trim() || addAppelMutation.isPending}
              >
                {addAppelMutation.isPending ? 'Enregistrement...' : 'Enregistrer'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}