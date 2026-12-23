import React, { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Calendar, X } from 'lucide-react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { handleError } from '../utils/ErrorHandler';
import { intervalleCreneau } from './agendaUtils';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';

const FORMULAIRE_VIDE = { start_date: '', end_date: '', start_time: '09:00', end_time: '18:00' };

export default function UnavailabilityManager() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState(FORMULAIRE_VIDE);

  const { data: unavailabilities = [], isLoading, isError } = useQuery({
    queryKey: ['unavailabilities'],
    queryFn: () => base44.entities.CalendarSlot.filter({ type: 'Bloque' }, '-start_time', 50)
  });

  const rafraichir = () => {
    queryClient.invalidateQueries({ queryKey: ['unavailabilities'] });
    queryClient.invalidateQueries({ queryKey: ['agendaData'] });
    queryClient.invalidateQueries({ queryKey: ['doctor-availability'] });
  };

  const createMutation = useMutation({
    mutationFn: async (data) => {
      const user = await base44.auth.me();
      return await base44.entities.CalendarSlot.create({
        medecin_email: user.email,
        // Heures saisies en heure locale, stockées en UTC.
        start_time: new Date(`${data.start_date}T${data.start_time}:00`).toISOString(),
        end_time: new Date(`${data.end_date}T${data.end_time}:00`).toISOString(),
        type: 'Bloque',
        statut: 'Indisponible'
      });
    },
    onSuccess: () => {
      rafraichir();
      toast.success('Indisponibilité ajoutée');
      setShowForm(false);
      setFormData(FORMULAIRE_VIDE);
    },
    onError: (error) => handleError(error, 'Indisponibilité')
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.CalendarSlot.delete(id),
    onSuccess: () => {
      rafraichir();
      toast.success('Indisponibilité supprimée');
    },
    onError: (error) => handleError(error, 'Suppression')
  });

  const { start_date, start_time, end_date, end_time } = formData;
  const complet = !!(start_date && start_time && end_date && end_time);
  const ordreInvalide = complet && `${end_date}T${end_time}` <= `${start_date}T${start_time}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Indisponibilités</h2>
        <Button onClick={() => setShowForm(!showForm)} size="sm">
          {showForm ? 'Annuler' : 'Ajouter une indisponibilité'}
        </Button>
      </div>

      {showForm && (
        <Card className="border-blue-200 bg-blue-50">
          <CardContent className="pt-5 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="indispo-debut">Date de début</Label>
                <Input
                  id="indispo-debut"
                  type="date"
                  value={formData.start_date}
                  onChange={(e) => setFormData({
                    ...formData,
                    start_date: e.target.value,
                    end_date: formData.end_date || e.target.value
                  })}
                />
              </div>
              <div>
                <Label htmlFor="indispo-fin">Date de fin</Label>
                <Input
                  id="indispo-fin"
                  min={formData.start_date || undefined}
                  type="date"
                  value={formData.end_date}
                  onChange={(e) => setFormData({...formData, end_date: e.target.value})}
                />
              </div>
              <div>
                <Label htmlFor="indispo-heure-debut">Heure de début</Label>
                <Input
                  id="indispo-heure-debut"
                  type="time"
                  value={formData.start_time}
                  onChange={(e) => setFormData({...formData, start_time: e.target.value})}
                />
              </div>
              <div>
                <Label htmlFor="indispo-heure-fin">Heure de fin</Label>
                <Input
                  id="indispo-heure-fin"
                  type="time"
                  value={formData.end_time}
                  onChange={(e) => setFormData({...formData, end_time: e.target.value})}
                />
              </div>
            </div>
            {ordreInvalide && (
              <p role="alert" className="text-sm text-red-600">La fin doit être postérieure au début.</p>
            )}
            <Button
              onClick={() => createMutation.mutate(formData)}
              disabled={!complet || ordreInvalide || createMutation.isPending}
              className="w-full"
            >
              Enregistrer l'indisponibilité
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="space-y-2">
        {isLoading && <p className="text-sm text-muted-foreground">Chargement...</p>}
        {isError && <p role="alert" className="text-sm text-red-600">Impossible de charger les indisponibilités.</p>}
        {!isLoading && !isError && unavailabilities.length === 0 && (
          <p className="text-sm text-muted-foreground">Aucune indisponibilité enregistrée.</p>
        )}
        {unavailabilities.map(unavail => {
          const plage = intervalleCreneau(unavail);
          return (
            <Card key={unavail.id} className="border-orange-200 bg-orange-50">
              <CardContent className="py-3 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Calendar className="w-5 h-5 text-orange-600" />
                  <div>
                    <p className="font-medium">
                      {plage
                        ? `${format(plage.debut, 'dd/MM/yyyy HH:mm', { locale: fr })} → ${format(plage.fin, 'dd/MM/yyyy HH:mm', { locale: fr })}`
                        : 'Dates invalides'}
                    </p>
                    <Badge variant="outline" className="text-xs mt-1">
                      Indisponible{unavail.medecin_email ? ` : ${unavail.medecin_email.split('@')[0]}` : ''}
                    </Badge>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    if (confirm('Supprimer cette indisponibilité ?')) deleteMutation.mutate(unavail.id);
                  }}
                  disabled={deleteMutation.isPending}
                  aria-label="Supprimer l'indisponibilité"
                >
                  <X className="w-4 h-4" />
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}