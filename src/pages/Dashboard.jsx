import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { Button } from '@/components/ui/button';
import { UserPlus, Calendar, Pill, Loader2, CreditCard, Settings2, MessageSquare } from 'lucide-react';
import { useI18n } from '../components/i18n/i18nContext';
import { useEIDReader } from '../components/eid/useEIDReader';
import { format } from 'date-fns';
import { fr, enUS, nl } from 'date-fns/locale';
import DashboardWidgetManager, { useDashboardWidgets } from '../components/dashboard/DashboardWidgetManager';
import { useOfflinePatients, useOfflineRendezVous } from '../components/offline/useOfflineData';
import OfflineBanner from '../components/offline/OfflineBanner';
import DashboardSearch from '../components/dashboard/DashboardSearch';

// Largeur de chaque widget dans la grille (le premier domine).
const WIDGET_SPANS = ['lg:col-span-8', 'lg:col-span-4'];
const DEFAULT_SPAN = 'lg:col-span-6 xl:col-span-4';

export default function Dashboard() {
  const { t, locale } = useI18n();
  const dateLocale = locale === 'nl' ? nl : locale === 'en' ? enUS : fr;
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const { readEID, isReading } = useEIDReader();
  const { config, visibleWidgets, toggleWidget, reorderWidgets, resetToDefault } = useDashboardWidgets();

  const { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: async () => {
      try {
        const u = await base44.auth.me();
        localStorage.setItem('fluxmed_cached_user', JSON.stringify(u));
        return u;
      } catch {
        return JSON.parse(localStorage.getItem('fluxmed_cached_user') || 'null');
      }
    },
  });

  const { data: patients = [] } = useOfflinePatients('-created_date', 50);
  // Précharge les rendez-vous du jour (utilisés par les widgets, y compris hors-ligne)
  useOfflineRendezVous(format(new Date(), 'yyyy-MM-dd'));

  const handleSearch = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(createPageUrl(`Patients?search=${encodeURIComponent(searchQuery)}`));
    }
  };

  const handleReadEID = async () => {
    const result = await readEID();
    if (result?.patient?.id) {
      navigate(createPageUrl(`Patients?patient=${result.patient.id}`));
    }
  };

  const filteredPatients = patients.filter(p => {
    if (!searchQuery || searchQuery.length < 2) return false;
    const name = p.name?.find(n => n.use === 'official');
    const fullName = `${(name?.given || []).join(' ')} ${name?.family || ''}`.toLowerCase();
    const niss = p.identifier?.find(id => id.system?.includes('ssin'))?.value || '';
    return fullName.includes(searchQuery.toLowerCase()) || niss.includes(searchQuery);
  });

  const hour = new Date().getHours();
  const greeting = hour < 12 ? t('dashboard.greeting.morning') : hour < 18 ? t('dashboard.greeting.afternoon') : t('dashboard.greeting.evening');

  const actions = [
    { label: t('dashboard.newPatient'), icon: UserPlus, page: 'Patients', primary: true },
    { label: t('dashboard.agenda'), icon: Calendar, page: 'Agenda' },
    { label: t('dashboard.prescriptions'), icon: Pill, page: 'Prescriptions' },
    { label: t('dashboard.secureMessaging'), icon: MessageSquare, page: 'Inbox' },
  ];

  const widgetManager = (
    <DashboardWidgetManager config={config} toggleWidget={toggleWidget} reorderWidgets={reorderWidgets} resetToDefault={resetToDefault} />
  );

  return (
    <div className="max-w-[120rem] mx-auto p-4 md:p-6 lg:p-8 space-y-6">
      <OfflineBanner />

      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {format(new Date(), "EEEE d MMMM", { locale: dateLocale })}
          </p>
          <h1 className="text-2xl md:text-[28px] font-semibold tracking-tight mt-1">
            {greeting}, {user?.full_name?.split(' ')[0] || 'Dr.'}
          </h1>
        </div>
        <Button variant="outline" onClick={handleReadEID} disabled={isReading} className="gap-2 shrink-0">
          {isReading ? <Loader2 className="animate-spin" /> : <CreditCard />}
          <span className="hidden sm:inline">{t('dashboard.readEid')}</span>
        </Button>
      </div>

      <DashboardSearch
        value={searchQuery}
        onChange={setSearchQuery}
        onSubmit={handleSearch}
        results={filteredPatients}
        onPick={(p) => navigate(createPageUrl(`Patients?patient=${p.id}`))}
        placeholder={t('dashboard.searchPlaceholder')}
      />

      <div className="flex gap-2 overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0 pb-1 scrollbar-none">
        {actions.map(a => (
          <Button
            key={a.page}
            variant={a.primary ? 'default' : 'outline'}
            onClick={() => navigate(createPageUrl(a.page))}
            className="h-10 rounded-full px-4 gap-2 shrink-0"
          >
            <a.icon />
            {a.label}
          </Button>
        ))}
      </div>

      <div className="flex items-center justify-between pt-2">
        <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted-foreground">{t('dashboard.myWidgets')}</h2>
        {widgetManager}
      </div>

      {visibleWidgets.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {visibleWidgets.map((widget, i) => (
            <div key={widget.id} className={WIDGET_SPANS[i] || DEFAULT_SPAN}>
              {widget.component}
            </div>
          ))}
        </div>
      ) : (
        <div className="border rounded-xl bg-card p-10 text-center">
          <Settings2 className="w-8 h-8 mx-auto text-muted-foreground/40 mb-2" />
          <p className="text-sm text-muted-foreground">{t('dashboard.noActiveWidget')}</p>
          <p className="text-xs text-muted-foreground mt-1 mb-4">{t('dashboard.customizeDashboard')}</p>
          {widgetManager}
        </div>
      )}
    </div>
  );
}