import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { UserPlus } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { createPageUrl } from '@/utils';
import ActionTile from '../components/ActionTile';
import { usePermissions, PERMISSIONS } from '../components/auth/RBACGuard';
import { useI18n } from '../components/i18n/i18nContext';
import OfflineBanner from '../components/offline/OfflineBanner';
import EIDReaderButton from '../components/patients/EIDReaderButton';
import NewPatientDialog from '../components/patients/NewPatientDialog';
import PatientSearch from '../components/patients/PatientSearch';
import HomeNotices from '../components/services/HomeNotices';
import TodayCares from '../components/nursing/TodayCares';
import TodayVisits from '../components/visit/TodayVisits';
import { isNurse } from '@/lib/staff';
import { dateLocale } from '@/i18n/dateLocale';

const cachedUser = () => {
  try {
    return JSON.parse(localStorage.getItem('fluxmed_cached_user') || 'null');
  } catch {
    return null;
  }
};

/** L'accueil ne sert qu'à une chose : arriver au dossier du patient. */
export default function Dashboard() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [showNewPatient, setShowNewPatient] = useState(false);

  const { data: user } = useQuery({
    queryKey: ['currentUser'],
    // Sans connexion : dernier utilisateur connu de ce poste.
    queryFn: () => base44.auth.me().catch(cachedUser),
  });
  const { hasPermission } = usePermissions(user);

  const now = new Date();
  const hour = now.getHours();
  const greeting = t(`dashboard.greeting.${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}`);
  const today = format(now, 'EEEE d MMMM', { locale: dateLocale });
  const openPatient = (patient) => navigate(createPageUrl(`Patients?patient=${patient.id}`));

  return (
    // Le bas compense la barre du haut : le bloc est au milieu du panneau, pas du reste.
    <div className="flex min-h-full flex-col px-4 pb-[3.75rem] lg:px-8">
      <OfflineBanner />
      <div className="mx-auto my-auto w-full max-w-[46rem]">
        <p className="text-muted-foreground first-letter:uppercase">{today}</p>
        <h1 className="mt-1 text-3xl font-medium sm:text-[2.5rem] sm:leading-tight">
          {[greeting, user?.full_name].filter(Boolean).join(', ')}
        </h1>

        {hasPermission(PERMISSIONS.VIEW_PATIENTS) && <PatientSearch large className="mt-7" />}

        {hasPermission(PERMISSIONS.CREATE_PATIENTS) && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4">
            <EIDReaderButton tile onPatientFound={openPatient} onPatientCreated={openPatient} />
            <ActionTile icon={UserPlus} label={t('dashboard.newPatient')} hint={t('dashboard.newPatientHint')} onClick={() => setShowNewPatient(true)} />
          </div>
        )}
        <HomeNotices>{hasPermission(PERMISSIONS.CREATE_CONSULTATIONS) && <TodayVisits doctorEmail={user?.email} />}{isNurse(user) && <TodayCares />}</HomeNotices>
      </div>

      <NewPatientDialog isOpen={showNewPatient} onClose={() => setShowNewPatient(false)} />
    </div>
  );
}
