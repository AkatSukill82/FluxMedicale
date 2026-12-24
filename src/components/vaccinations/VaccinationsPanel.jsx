import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import IntegrationStatusBanner from '@/components/integrations/IntegrationStatusBanner';
import { formatDate } from '@/components/prescriptions/drugSafety';
import { 
  Syringe, 
  Calendar,
  MapPin,
  User,
  ExternalLink,
  Loader2,
  Plus
} from 'lucide-react';
import { useVaccinations } from './useVaccinations';

/** @param {() => void} [onAdd]  ouvre la saisie d'un vaccin ; sans droit d'encoder, le bouton n'apparaît pas */
export default function VaccinationsPanel({ patient, showVaccinetSync = false, onAdd }) {
  const { data: vaccinations = [], isLoading, isPending, refetch } = useVaccinations(patient?.id);
  // Une lecture en pause (sans connexion) n'est pas une liste vide.
  const isUnread = isPending && !isLoading;

  return (
    <div className="space-y-6">
      {/* En-tête */}
      {!showVaccinetSync && (
        <div className="flex flex-wrap justify-between items-start gap-3">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">Vaccinations</h2>
            <p className="text-slate-600 text-sm mt-1">
              Vaccinations encodées dans FluxMed
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => window.open('https://vaccination-info.be/calendrier', '_blank', 'noopener,noreferrer')}
            >
              <ExternalLink /> Calendrier vaccinal
            </Button>
            {onAdd && <Button onClick={onAdd}><Plus /> Encoder un vaccin</Button>}
          </div>
        </div>
      )}

      {/* Boutons de synchronisation Vaccinet */}
      {showVaccinetSync && (
        <div className="flex flex-wrap gap-2 mb-4">
          <Button
            variant="outline"
            size="sm"
            disabled
            title="Bientôt disponible"
            className="border-blue-300 text-blue-700"
          >
            <Syringe className="w-4 h-4 mr-2" />
            Synchroniser Vaccinnet+ (Flandre)
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled
            title="Bientôt disponible"
            className="border-purple-300 text-purple-700"
          >
            <Syringe className="w-4 h-4 mr-2" />
            Synchroniser e-Vax (Wallonie-Bruxelles)
          </Button>
        </div>
      )}

      <IntegrationStatusBanner service="vaccinnet" />

      {/* Chargement */}
      {isLoading && (
        <Card>
          <CardContent className="p-12 text-center">
            <Loader2 className="w-8 h-8 mx-auto text-blue-600 animate-spin mb-3" />
            <p className="text-slate-600">Chargement des vaccinations...</p>
          </CardContent>
        </Card>
      )}

      {/* Liste des vaccinations */}
      {isUnread && (
        <Card>
          <CardContent className="p-5 text-center space-y-3">
            <p>Les vaccinations n'ont pas pu être chargées.</p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>Réessayer</Button>
          </CardContent>
        </Card>
      )}

      {!isLoading && !isUnread && vaccinations.length === 0 && (
        <Card>
          <CardContent className="p-12 text-center">
            <Syringe className="w-16 h-16 mx-auto text-slate-300 mb-4" />
            <h3 className="text-lg font-semibold text-slate-700 mb-2">
              Aucune vaccination encodée dans FluxMed
            </h3>
            <p className="text-slate-500">
              Les registres Vaccinnet+ et e-vax ne sont pas consultés : vérifiez-y l'historique du patient.
            </p>
          </CardContent>
        </Card>
      )}

      {!isLoading && vaccinations.length > 0 && (
        <div className="space-y-3">
          {vaccinations.map((vaccin) => (
            <Card key={vaccin.id} className="hover:shadow-md transition-shadow">
              <CardContent className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-start gap-4">
                    <div className="w-12 h-12 shrink-0 bg-blue-100 rounded-lg flex items-center justify-center">
                      <Syringe className="w-6 h-6 text-blue-600" />
                    </div>
                    <div className="min-w-0 flex-1 pt-3">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <h4 className="font-semibold text-slate-900">{vaccin.vaccine_name}</h4>
                        {vaccin.dose_number && <Badge variant="outline">Dose {vaccin.dose_number}</Badge>}
                      </div>

                      <div className="grid gap-x-4 gap-y-2 text-sm text-slate-600 sm:grid-cols-2">
                        <div className="flex items-center gap-2">
                          <Calendar className="w-4 h-4" />
                          {formatDate(vaccin.vaccination_date, 'dd MMMM yyyy', 'Date inconnue')}
                        </div>
                        {vaccin.administered_by && (
                          <div className="flex items-center gap-2">
                            <User className="w-4 h-4" />
                            <span className="min-w-0 break-words">{vaccin.administered_by}</span>
                          </div>
                        )}
                        {vaccin.site && (
                          <div className="flex items-center gap-2">
                            <MapPin className="w-4 h-4" />
                            {vaccin.site}
                          </div>
                        )}
                        <div>
                          <span className="font-medium">Lot :</span> {vaccin.lot_number || 'non renseigné'}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}


      {/* Liens utiles */}
      <Card className="bg-blue-50 border-blue-200">
        <CardContent className="p-4">
          <h4 className="font-semibold text-blue-900 mb-2">Liens utiles</h4>
          <div className="flex flex-col gap-2 text-sm">
            <a 
              href="https://www.vaccination-info.be/" 
              target="_blank" 
              rel="noopener noreferrer"
              className="text-blue-600 hover:underline flex items-center gap-1"
            >
              <ExternalLink className="w-3 h-3" />
              Portail d'information vaccination
            </a>
            <a 
              href="https://www.laatjevaccineren.be/" 
              target="_blank" 
              rel="noopener noreferrer"
              className="text-blue-600 hover:underline flex items-center gap-1"
            >
              <ExternalLink className="w-3 h-3" />
              Vaccinnet+ (Agentschap Zorg en Gezondheid)
            </a>
            <a 
              href="https://www.e-vax.be/" 
              target="_blank" 
              rel="noopener noreferrer"
              className="text-blue-600 hover:underline flex items-center gap-1"
            >
              <ExternalLink className="w-3 h-3" />
              e-vax (Fédération Wallonie-Bruxelles)
            </a>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}