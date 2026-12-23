import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
import {
  Search,
  User,
  Calendar,
  FileText,
  CreditCard,
  Settings,
  Inbox,
  Users,
  Shield,
  Package,
  Pill,
  Zap,
  Clock,
  TrendingUp
} from 'lucide-react';
import { useI18n } from './i18n/i18nContext';
import { Badge } from '@/components/ui/badge';
import { DialogTitle } from '@/components/ui/dialog';
import { format } from 'date-fns';
import { PERMISSIONS, usePermissions } from './auth/RBACGuard';
import { isKnownPage, permissionForPage } from '@/lib/routePermissions';
import { useEIDReader } from './eid/useEIDReader';
import { getPatientDisplayName, getRdvPatientName } from './agenda/agendaUtils';

/**
 * Lance une lecture eID au montage puis se retire. Isolé dans son propre composant
 * pour que la détection du lecteur ne s'exécute qu'à la demande.
 */
function LectureEid({ onTerminee }) {
  const { readEID } = useEIDReader();
  const lancee = useRef(false);

  useEffect(() => {
    if (lancee.current) return;
    lancee.current = true;
    Promise.resolve(readEID()).then(onTerminee, () => onTerminee(null));
  }, [readEID, onTerminee]);

  return null;
}

export default function CommandPalette() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [lectureEid, setLectureEid] = useState(false);

  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });
  const { hasPermission } = usePermissions(currentUser);
  const peutOuvrir = (page) =>
    isKnownPage(page) && (permissionForPage(page) === null || hasPermission(permissionForPage(page)));

  const { data: patients = [], isLoading: chargementPatients } = useQuery({
    queryKey: ['patients', 'palette'],
    queryFn: () => base44.entities.Patient.list('-created_date'),
    enabled: open // Only load when palette is open
  });

  const { data: appointments = [] } = useQuery({
    queryKey: ['rendezVous', 'palette'],
    queryFn: () => base44.entities.RendezVous.list('-date'),
    enabled: open
  });

  const handleEidTerminee = useCallback((result) => {
    setLectureEid(false);
    if (result?.patient?.id) navigate(createPageUrl(`Patients?patient=${result.patient.id}`));
  }, [navigate]);

  // Keyboard shortcut: Cmd/Ctrl + K
  useEffect(() => {
    const down = (e) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((open) => !open);
      }
    };

    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, []);

  const pages = [
    { icon: TrendingUp, label: t('nav.dashboard'), value: 'Dashboard', keywords: ['home', 'accueil', 'dashboard'] },
    { icon: Users, label: t('nav.patients'), value: 'Patients', keywords: ['patients', 'dossiers'] },
    { icon: Calendar, label: t('nav.agenda'), value: 'Agenda', keywords: ['agenda', 'rendez-vous', 'calendar'] },
    { icon: Clock, label: 'Garde', value: 'Garde', keywords: ['garde', 'permanence'] },
    { icon: Pill, label: 'Prescriptions', value: 'Prescriptions', keywords: ['prescriptions', 'ordonnances', 'recip-e'] },
    { icon: Inbox, label: t('nav.inbox'), value: 'Inbox', keywords: ['inbox', 'messages', 'ehealth'] },
    { icon: TrendingUp, label: 'Statistiques', value: 'Statistiques', keywords: ['statistiques', 'analyses', 'rapports'] },
    { icon: Package, label: 'Stock', value: 'Stock', keywords: ['stock', 'inventaire', 'matériel'] },
    { icon: CreditCard, label: t('nav.billing'), value: 'Facturation', keywords: ['facturation', 'billing', 'mycarenet'] },
    { icon: Settings, label: t('nav.profile'), value: 'ProfilMedecin', keywords: ['profil', 'settings', 'paramètres'] },
    { icon: Shield, label: t('nav.security'), value: 'Securite', keywords: ['sécurité', 'mfa', '2fa'] },
    { icon: FileText, label: 'Documentation', value: 'Documentation', keywords: ['documentation', 'aide', 'help'] },
  ].filter(page => peutOuvrir(page.value));

  const actions = [
    { 
      icon: User, 
      label: 'Gérer les patients', 
      page: 'Patients',
      action: () => navigate(createPageUrl('Patients')),
      keywords: ['nouveau', 'patient', 'créer']
    },
    { 
      icon: Calendar, 
      label: 'Planifier un rendez-vous', 
      page: 'Agenda',
      action: () => navigate(createPageUrl('Agenda')),
      keywords: ['nouveau', 'rdv', 'rendez-vous']
    },
    { 
      icon: Zap, 
      label: 'Lire carte eID', 
      page: 'Patients',
      permission: PERMISSIONS.CREATE_PATIENTS, // la lecture crée le dossier s'il n'existe pas
      action: () => setLectureEid(true),
      keywords: ['eid', 'carte', 'lecture']
    },
  ].filter(action => peutOuvrir(action.page) && (!action.permission || hasPermission(action.permission)));

  const filteredPatients = useMemo(() => {
    if (!search || search.length < 2) return [];
    const term = search.trim().toLowerCase();
    return patients.filter(p => {
      const fullName = getPatientDisplayName(p).toLowerCase();
      const niss = p.identifier?.find(id => id.system?.includes('ssin'))?.value || '';
      return term.split(/\s+/).every(mot => fullName.includes(mot)) || niss.includes(term);
    }).slice(0, 5);
  }, [search, patients]);

  const filteredAppointments = useMemo(() => {
    if (!search || search.length < 2) return [];
    const term = search.trim().toLowerCase();
    const today = format(new Date(), 'yyyy-MM-dd');
    // Les plus proches d'abord.
    return appointments
      .filter(a => a.date >= today && a.statut !== 'Annulé' && (
        getRdvPatientName(a, patients).toLowerCase().includes(term) || a.motif?.toLowerCase().includes(term)
      ))
      .sort((a, b) => `${a.date}${a.heure_debut}`.localeCompare(`${b.date}${b.heure_debut}`))
      .slice(0, 5);
  }, [search, appointments, patients]);

  const handleSelect = useCallback((callback) => {
    setOpen(false);
    setSearch('');
    callback();
  }, []);

  return (
    <>
      {/* Global search trigger button */}
      <button
        onClick={() => setOpen(true)}
        aria-keyshortcuts="Control+K Meta+K"
        className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-full border-0 bg-secondary px-5 text-base text-muted-foreground transition-colors hover:border-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-md"
      >
        <Search className="h-4 w-4 shrink-0" />
        <span className="truncate">Patient, page ou action</span>
        <kbd className="pointer-events-none ml-auto hidden shrink-0 rounded-full border bg-card px-2.5 py-0.5 text-xs lg:block">
          Ctrl K
        </kbd>
      </button>

      {lectureEid && <LectureEid onTerminee={handleEidTerminee} />}

      <CommandDialog open={open} onOpenChange={setOpen}>
        <DialogTitle className="sr-only">Recherche rapide</DialogTitle>
        <CommandInput 
          placeholder="Rechercher patients, actions, pages..." 
          value={search}
          onValueChange={setSearch}
        />
        <CommandList>
          <CommandEmpty>{chargementPatients ? 'Chargement...' : 'Aucun résultat trouvé.'}</CommandEmpty>

          {/* Pages */}
          <CommandGroup heading="Pages">
            {pages.map((page) => (
              <CommandItem
                key={page.value}
                value={`page ${page.label} ${page.keywords.join(' ')}`}
                onSelect={() => handleSelect(() => navigate(createPageUrl(page.value)))}
              >
                <page.icon className="mr-2 h-4 w-4" />
                <span>{page.label}</span>
              </CommandItem>
            ))}
          </CommandGroup>

          <CommandSeparator />

          {/* Actions */}
          <CommandGroup heading="Actions rapides">
            {actions.map((action, index) => (
              <CommandItem
                key={index}
                value={`action ${action.label} ${action.keywords.join(' ')}`}
                onSelect={() => handleSelect(action.action)}
              >
                <action.icon className="mr-2 h-4 w-4" />
                <span>{action.label}</span>
              </CommandItem>
            ))}
          </CommandGroup>

          {/* Patients (only show when searching) */}
          {filteredPatients.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading="Patients">
                {filteredPatients.map((patient) => {
                  const fullName = getPatientDisplayName(patient) || 'Patient sans nom';
                  const niss = patient.identifier?.find(id => id.system?.includes('ssin'))?.value || '';
                  
                  return (
                    <CommandItem
                      key={patient.id}
                      value={`patient ${fullName} ${niss} ${patient.id}`}
                      keywords={[search]}
                      onSelect={() => handleSelect(() => navigate(createPageUrl(`Patients?patient=${patient.id}`)))}
                    >
                      <User className="mr-2 h-4 w-4" />
                      <div className="flex-1">
                        <div className="font-medium">{fullName}</div>
                        <div className="text-xs text-muted-foreground">NISS : {niss || 'non renseigné'}</div>
                      </div>
                      {patient.birthDate && <Badge variant="outline">{patient.birthDate.split('-').reverse().join('/')}</Badge>}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </>
          )}

          {/* Appointments (only show when searching) */}
          {filteredAppointments.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading="Rendez-vous à venir">
                {filteredAppointments.map((appointment) => (
                  <CommandItem
                    key={appointment.id}
                    value={`rdv ${getRdvPatientName(appointment, patients)} ${appointment.motif || ''} ${appointment.id}`}
                    keywords={[search]}
                    onSelect={() => handleSelect(() => navigate(createPageUrl(`Agenda?date=${appointment.date}`)))}
                  >
                    <Clock className="mr-2 h-4 w-4" />
                    <div className="flex-1">
                      <div className="font-medium">{getRdvPatientName(appointment, patients)}</div>
                      <div className="text-xs text-muted-foreground">
                        {appointment.date.split('-').reverse().join('/')} à {appointment.heure_debut}{appointment.motif ? ` • ${appointment.motif}` : ''}
                      </div>
                    </div>
                    <Badge variant="outline">{appointment.type_consultation}</Badge>
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          )}
        </CommandList>
      </CommandDialog>
    </>
  );
}