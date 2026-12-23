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
  Loader2
} from 'lucide-react';
import { useVaccinations } from './useVaccinations';

export default function VaccinationsPanel({ patient, showVaccinetSync = false }) {
  const { data: vaccinations = [], isLoading, isError, refetch } = useVaccinations(patient?.id);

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
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.open('https://vaccination-info.be/calendrier', '_blank', 'noopener,noreferrer')}
          >
            <ExternalLink className="w-4 h-4 mr-2" />
            Calendrier vaccinal
          </Button>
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
      {isError && (
        <Card>
          <CardContent className="p-5 text-center space-y-3">
            <p>Les vaccinations n'ont pas pu être chargées.</p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>Réessayer</Button>
          </CardContent>
        </Card>
      )}

      {!isLoading && !isError && vaccinations.length === 0 && (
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
                  <div className="flex items-start gap-4 flex-1">
                    <div className="w-12 h-12 shrink-0 bg-blue-100 rounded-lg flex items-center justify-center">
                      <Syringe className="w-6 h-6 text-blue-600" />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <h4 className="font-semibold text-slate-900">{vaccin.vaccine_name}</h4>
                        {vaccin.dose_number && <Badge variant="outline">Dose {vaccin.dose_number}</Badge>}
                      </div>

                      <div className="grid grid-cols-2 gap-4 text-sm text-slate-600">
                        <div className="flex items-center gap-2">
                          <Calendar className="w-4 h-4" />
                          {formatDate(vaccin.vaccination_date, 'dd MMMM yyyy', 'Date inconnue')}
                        </div>
                        {vaccin.administered_by && (
                          <div className="flex items-center gap-2">
                            <User className="w-4 h-4" />
                            {vaccin.administered_by}
                          </div>
                        )}
                        {vaccin.site && (
                          <div className="flex items-center gap-2">
                            <MapPin className="w-4 h-4" />
                            {vaccin.site}
                          </div>
                        )}
                        <div>
                          <span className="font-medium">Lot:</span> {vaccin.lot_number || 'non renseigné'}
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