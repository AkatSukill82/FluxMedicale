import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Search, UserPlus } from 'lucide-react';
import { useI18n } from '../components/i18n/i18nContext';
import PageHeader from '../components/PageHeader';
import EIDReaderButton from '../components/patients/EIDReaderButton';
import NewPatientDialog from '../components/patients/NewPatientDialog';
import { usePermissions, PERMISSIONS } from '../components/auth/RBACGuard';
import { format } from 'date-fns';
import { fr, enUS, nl } from 'date-fns/locale';
import DashboardWidgetManager, { useDashboardWidgets } from '../components/dashboard/DashboardWidgetManager';
import { useOfflinePatients } from '../components/offline/useOfflineData';
import OfflineBanner from '../components/offline/OfflineBanner';
import { getPatientDisplayName } from '../components/agenda/agendaUtils';
import { toast } from 'sonner';

export default function Dashboard() {
  const { t, locale } = useI18n();
  const dateLocale = locale === 'nl' ? nl : locale === 'en' ? enUS : fr;
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [showNewPatient, setShowNewPatient] = useState(false);
  const { config, visibleWidgets, toggleWidget, reorderWidgets, resetToDefault } = useDashboardWidgets();

  const { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: async () => {
      try {
        const u = await base44.auth.me();
        localStorage.setItem('fluxmed_cached_user', JSON.stringify(u));
        return u;
      } catch {
        try {
          return JSON.parse(localStorage.getItem('fluxmed_cached_user') || 'null');
        } catch {
          return null;
        }
      }
    },
  });

  const { hasPermission } = usePermissions(user);

  // Toute la patientèle : la recherche doit aussi trouver les anciens dossiers.
  const { data: patients = [], isLoading: loadingPatients } = useOfflinePatients('-created_date', 5000);

  const handleSearch = (e) => {
    e.preventDefault();
    if (!searchQuery.trim() || loadingPatients) return;
    if (filteredPatients.length === 1) {
      navigate(createPageUrl(`Patients?patient=${filteredPatients[0].id}`));
    } else if (filteredPatients.length > 1) {
      toast.info(`${filteredPatients.length} patients correspondent : choisissez dans la liste.`);
    } else {
      toast.info('Aucun patient ne correspond à cette recherche.');
    }
  };

  const openPatient = (patient) => navigate(createPageUrl(`Patients?patient=${patient.id}`));

  const filteredPatients = patients.filter(p => {
    const terme = searchQuery.trim().toLowerCase();
    if (terme.length < 2) return false;
    // Recherche dans les deux sens : « Marie Dupont » comme « Dupont Marie ».
    const nom = getPatientDisplayName(p).toLowerCase();
    if (terme.split(/\s+/).every(mot => nom.includes(mot))) return true;
    // NISS saisi avec ou sans séparateurs.
    const chiffres = terme.replace(/[\s.-]/g, '');
    if (!/^\d{2,}$/.test(chiffres)) return false;
    const niss = p.identifier?.find(id => id.system?.includes('ssin'))?.value || '';
    return niss.replace(/\D/g, '').includes(chiffres);
  });

  const canCreatePatient = hasPermission(PERMISSIONS.CREATE_PATIENTS);
  const hour = new Date().getHours();
  const greeting = t(`dashboard.greeting.${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}`);
  const today = format(new Date(), 'EEEE d MMMM', { locale: dateLocale });
  // Deux colonnes remplies en alternance, dans l'ordre choisi par l'utilisateur.
  const columns = [0, 1].map((side) => visibleWidgets.filter((_, index) => index % 2 === side));

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 lg:p-8">
      <OfflineBanner />

      <PageHeader
        title={today.charAt(0).toUpperCase() + today.slice(1)}
        description={[greeting, user?.full_name].filter(Boolean).join(', ')}
      >
        <DashboardWidgetManager
          config={config}
          toggleWidget={toggleWidget}
          reorderWidgets={reorderWidgets}
          resetToDefault={resetToDefault}
        />
        {canCreatePatient && (
          <Button variant="outline" onClick={() => setShowNewPatient(true)}>
            <UserPlus /> {t('dashboard.newPatient')}
          </Button>
        )}
      </PageHeader>

      <div className="flex flex-col gap-3 sm:flex-row">
        <form onSubmit={handleSearch} className="relative flex-1" role="search">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder={t('dashboard.searchPlaceholder')}
            aria-label={t('dashboard.searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-12 pl-12 text-base md:text-base"
          />
          {filteredPatients.length > 0 && (
            <ul className="absolute z-20 mt-1 max-h-96 w-full divide-y overflow-y-auto rounded-md border bg-popover shadow-lg">
              {filteredPatients.slice(0, 8).map((p) => (
                <li key={p.id}>
                  <Link
                    to={createPageUrl(`Patients?patient=${p.id}`)}
                    className="flex items-baseline justify-between gap-4 px-4 py-3 hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                  >
                    <span className="truncate font-medium">{getPatientDisplayName(p) || 'Patient sans nom'}</span>
                    <span className="tabular shrink-0 text-sm text-muted-foreground">{p.birthDate?.split('-').reverse().join('/')}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </form>
        {canCreatePatient && (
          <EIDReaderButton
            size="lg"
            onPatientFound={openPatient}
            onPatientCreated={openPatient}
          />
        )}
      </div>

      {visibleWidgets.length === 0 ? (
        <p className="rounded-xl border bg-card px-5 py-8 text-sm text-muted-foreground">
          {t('dashboard.noActiveWidget')}. {t('dashboard.customizeDashboard')}
        </p>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          {columns.map((widgets, side) => (
            <div key={side} className="space-y-6">
              {widgets.map((widget) => <React.Fragment key={widget.id}>{widget.component}</React.Fragment>)}
            </div>
          ))}
        </div>
      )}

      <NewPatientDialog isOpen={showNewPatient} onClose={() => setShowNewPatient(false)} />
    </div>
  );
}
