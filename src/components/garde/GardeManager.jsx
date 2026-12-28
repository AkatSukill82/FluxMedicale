import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MoonStar, PhoneCall, Plus } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { ask } from '@/components/ask';
import { doneWithUndo } from '@/lib/undo';
import EmptyState from '../EmptyState';
import { LoadingRows } from '../Loading';
import PageHeader from '../PageHeader';
import { handleError } from '../utils/ErrorHandler';
import GardeHistory from './GardeHistory';
import { TypeBadge } from './GardeParts';
import GardePlanning from './GardePlanning';
import GardeStats from './GardeStats';
import { estActive, formatDate, GARDE_TYPES, URGENCE_LEVELS } from './gardeLook';

export default function GardeManager() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('planning');
  const [showNewGarde, setShowNewGarde] = useState(false);
  const [showNewAppel, setShowNewAppel] = useState(false);
  const [selectedGarde, setSelectedGarde] = useState(null);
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
    onSuccess: (_, gardeId) => {
      const refresh = () => queryClient.invalidateQueries({ queryKey: ['gardes'] });
      refresh();
      doneWithUndo('Garde annulée', async () => { await base44.entities.GardeService.update(gardeId, { status: 'planifiee' }); refresh(); }, 'La remettre');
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

  const cancel = async (garde) => {
    if (await ask({ title: 'Annuler cette garde ?', confirm: 'Annuler la garde', cancel: 'La garder', danger: true })) annulerGardeMutation.mutate(garde.id);
  };

  if (isError) {
    return (
      <div role="alert" className="text-center py-12 space-y-4">
        <p className="text-muted-foreground">Les gardes n'ont pas pu être chargées.</p>
        <Button variant="outline" onClick={() => refetch()}>Réessayer</Button>
      </div>
    );
  }

  const plan = <Button onClick={() => setShowNewGarde(true)} disabled={!currentUser}><Plus /> Planifier une garde</Button>;
  const filters = { gardes, type: filterType, onType: setFilterType, period: filterPeriod, onPeriod: setFilterPeriod };

  return (
    <div className="space-y-4">
      <PageHeader title="Service de garde">{gardes.length > 0 && plan}</PageHeader>

      {gardeEnCours && (
        <section aria-label="Garde en cours" className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-3xl bg-green-100 p-4 text-green-900 sm:px-5">
          <span aria-hidden="true" className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-card text-green-700"><PhoneCall className="h-6 w-6" /></span>
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-lg font-semibold">Garde en cours <TypeBadge garde={gardeEnCours} /></h2>
            <p className="tabular">
              {formatDate(gardeEnCours.date_debut, 'dd/MM HH:mm')} - {formatDate(gardeEnCours.date_fin, 'dd/MM HH:mm')}
              {[gardeEnCours.medecin_nom, gardeEnCours.zone_garde].filter(Boolean).map((text) => <span key={text} translate="no">, {text}</span>)}
            </p>
          </div>
          <p className="tabular flex items-baseline gap-2"><span className="text-3xl font-semibold">{gardeEnCours.nb_appels || 0}</span> <span>{gardeEnCours.nb_appels > 1 ? 'appels' : 'appel'}</span></p>
          <Button className="max-sm:w-full" onClick={() => { setSelectedGarde(gardeEnCours); setShowNewAppel(true); }}><Plus /> Nouvel appel</Button>
        </section>
      )}

      {isLoading ? <LoadingRows label="Chargement des gardes" className="rounded-3xl border p-3" /> : gardes.length === 0 ? (
        <EmptyState icon={MoonStar} title="Aucune garde pour l'instant" text="Planifiez votre première garde. Pendant la garde, vous y notez chaque appel, son urgence et ce qui a été fait." className="rounded-3xl bg-secondary/60 md:min-h-[60vh]">{plan}</EmptyState>
      ) : (
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="planning">Planning</TabsTrigger>
            <TabsTrigger value="historique">Historique</TabsTrigger>
            <TabsTrigger value="statistiques">Statistiques</TabsTrigger>
          </TabsList>
          <TabsContent value="planning"><GardePlanning gardes={gardes} canCancel={(garde) => estAMoi(garde) || currentUser?.role === 'admin'} onCancel={cancel} isCancelling={annulerGardeMutation.isPending} /></TabsContent>
          <TabsContent value="historique"><GardeHistory {...filters} /></TabsContent>
          <TabsContent value="statistiques"><GardeStats {...filters} /></TabsContent>
        </Tabs>
      )}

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