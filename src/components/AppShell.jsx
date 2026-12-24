import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity, BarChart3, BookOpen, Bot, Calendar, ChevronsLeft, ChevronsRight, Cloud, CreditCard, Home,
  LayoutDashboard, LogOut, Menu, MessageSquare, Package, Phone, Pill, Shield, UserCog, UserRound, Users, WifiOff,
} from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { cn } from '@/lib/utils';
import { createPageUrl } from '@/utils';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useI18n } from './i18n/i18nContext';
import LanguageSelector from './i18n/LanguageSelector';
import MedicalAssistant from './agent/MedicalAssistant';
import CommandPalette from './CommandPalette';
import NotificationBell from './notifications/NotificationBell';
import ThinLogoutCollector from './thin/ThinLogoutCollector';
import OfflineModePanel from './offline/OfflineModePanel';
import { useSyncManager } from './offline/useSyncManager';

const COLLAPSED_KEY = 'fluxmed_menu_replie';

const NAV_ITEMS = [
  { label: 'nav.home', path: 'Dashboard', icon: LayoutDashboard },
  { label: 'nav.agenda', path: 'Agenda', icon: Calendar },
  { label: 'nav.patients', path: 'Patients', icon: Users },
  { label: 'dashboard.prescriptions', path: 'Prescriptions', icon: Pill },
  { label: 'nav.messaging', path: 'Inbox', icon: MessageSquare },
  { label: 'nav.guard', path: 'Garde', icon: Phone },
  { label: 'nav.billing', path: 'Facturation', icon: CreditCard },
  { label: 'nav.stocks', path: 'Stock', icon: Package },
  { label: 'nav.statistics', path: 'Statistiques', icon: BarChart3 },
  { label: 'nav.users', path: 'Utilisateurs', icon: UserCog, adminOnly: true },
  { label: 'nav.audit', path: 'Audit', icon: Activity, adminOnly: true },
  { label: 'nav.security', path: 'Securite', icon: Shield },
  { label: 'nav.documentation', path: 'Documentation', icon: BookOpen },
];
// Toujours sous le pouce sur téléphone ; le reste est dans « Menu ».
const PHONE_ITEMS = NAV_ITEMS.slice(0, 4);

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring';

const getInitials = (name) =>
  (name || '').split(/\s+/).map((word) => word[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();

function useNavigation(user) {
  const { pathname } = useLocation();
  // « / » affiche le tableau de bord.
  const isActive = (path) => pathname === createPageUrl(path) || (path === 'Dashboard' && pathname === '/');
  return { isActive, items: NAV_ITEMS.filter((item) => user?.role === 'admin' || !item.adminOnly) };
}

function Logo({ className }) {
  return (
    <svg viewBox="0 0 34 34" className={className} aria-hidden="true">
      <rect width="34" height="34" rx="12" className="fill-primary" />
      <path className="fill-orange-200" d="M13.500 8h7v5.500H26v7h-5.500V26h-7v-5.500H8v-7h5.500z" />
    </svg>
  );
}

/**
 * Menu de côté. Tablette (ou menu replié) : grande icône et son nom dessous.
 * Grand écran : icône et nom côte à côte. Les lignes se resserrent pour que
 * toutes les pages restent visibles, même sur un écran peu haut.
 */
function SideMenu({ user, collapsed, onLogout }) {
  const { t } = useI18n();
  const { isActive, items } = useNavigation(user);
  const role = { admin: 'common.admin', editor: 'common.editor' }[user?.role] || 'common.reader';
  const wide = !collapsed;

  return (
    <div className={cn('flex h-full w-[6.75rem] flex-col rounded-3xl bg-sidebar p-2 text-sidebar-foreground', wide && 'xl:w-60 xl:p-3')}>
      <div className={cn('flex shrink-0 items-center justify-center gap-3 py-2 [@media(max-height:760px)]:hidden', wide && 'xl:justify-start xl:px-3')}>
        <Logo className="h-9 w-9 shrink-0" />
        {wide && <span className="hidden text-xl font-extrabold text-foreground xl:inline">FluxMed</span>}
      </div>

      <nav aria-label="FluxMed" className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
        <ul className="flex min-h-full flex-col gap-0.5">
          {items.map(({ label, path, icon: Icon }) => (
            <li key={path} className={cn('flex max-h-[4.75rem] min-h-[2.75rem] flex-1', wide && 'xl:max-h-[3.25rem] xl:min-h-[2.25rem]')}>
              <Link
                to={createPageUrl(path)}
                aria-current={isActive(path) ? 'page' : undefined}
                className={cn(
                  'flex w-full flex-col items-center justify-center gap-1 rounded-lg text-center text-[0.8rem] font-semibold leading-none transition-colors hover:bg-sidebar-accent',
                  FOCUS,
                  wide && 'xl:flex-row xl:justify-start xl:gap-3.5 xl:px-4 xl:text-base',
                  isActive(path) && 'bg-primary font-bold text-primary-foreground hover:bg-primary'
                )}
              >
                <Icon className="h-6 w-6 shrink-0" />
                <span>{t(label)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {user && (
        <div className="flex shrink-0 items-center justify-between pt-2">
          <Link
            to={createPageUrl('ProfilMedecin')}
            title={t('nav.profile')}
            aria-label={`${t('nav.profile')} : ${user.full_name || ''}`}
            aria-current={isActive('ProfilMedecin') ? 'page' : undefined}
            className={cn('flex min-w-0 items-center gap-3 rounded-full hover:bg-sidebar-accent', FOCUS, wide && 'xl:flex-1')}
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-orange-200 text-sm font-extrabold text-foreground">
              {getInitials(user.full_name)}
            </span>
            {wide && (
              <span className="hidden min-w-0 leading-tight xl:block">
                <span className="block break-words text-sm font-bold text-foreground">{user.full_name}</span>
                <span className="block text-xs">{t(role)}</span>
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={onLogout}
            title={t('nav.logout')}
            aria-label={t('nav.logout')}
            className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-sidebar-accent', FOCUS)}
          >
            <LogOut className="h-6 w-6" />
          </button>
        </div>
      )}
    </div>
  );
}

/** Téléphone : quatre pages au pouce, et toutes les autres en grandes touches dans « Menu ». */
function PhoneBar({ user, onHomeVisit, onLogout }) {
  const { t } = useI18n();
  const { isActive, items } = useNavigation(user);
  const [open, setOpen] = useState(false);
  const inBar = PHONE_ITEMS.some(({ path }) => isActive(path));
  const cell = (active) => cn('flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg text-[0.75rem] font-bold leading-none', FOCUS, active && 'bg-primary text-primary-foreground');
  const tile = (active) => cn('flex min-h-[5.500rem] flex-col items-center justify-center gap-2 rounded-xl bg-secondary px-1 text-center text-sm font-bold leading-tight', FOCUS, active && 'bg-primary text-primary-foreground');

  return (
    <>
      <nav aria-label="FluxMed" className="no-print grid shrink-0 grid-cols-[1fr_1fr_1fr_1.3fr_1fr] gap-0.5 bg-sidebar px-1.5 pt-1.5 text-sidebar-foreground [padding-bottom:max(0.375rem,env(safe-area-inset-bottom))] md:hidden">
        {PHONE_ITEMS.map(({ label, path, icon: Icon }) => (
          <Link key={path} to={createPageUrl(path)} aria-current={isActive(path) ? 'page' : undefined} className={cell(isActive(path))}>
            <Icon className="h-6 w-6" />
            <span>{t(label)}</span>
          </Link>
        ))}
        <button type="button" onClick={() => setOpen(true)} aria-label={t('nav.open')} className={cell(!inBar)}>
          <Menu className="h-6 w-6" />
          <span>Menu</span>
        </button>
      </nav>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[92dvh] overflow-y-auto rounded-t-3xl border-0 p-4 pb-8 md:hidden">
          <SheetTitle className="flex h-9 items-center gap-3 text-xl font-extrabold"><Logo className="h-9 w-9" /> FluxMed</SheetTitle>
          <SheetDescription className="sr-only">{t('nav.open')}</SheetDescription>
          <div className="mt-5 grid grid-cols-3 gap-2.5" onClick={() => setOpen(false)}>
            {items.map(({ label, path, icon: Icon }) => (
              <Link key={path} to={createPageUrl(path)} aria-current={isActive(path) ? 'page' : undefined} className={tile(isActive(path))}>
                <Icon className="h-6 w-6" /> {t(label)}
              </Link>
            ))}
            <Link to={createPageUrl('ProfilMedecin')} className={tile(isActive('ProfilMedecin'))}><UserRound className="h-6 w-6" /> {t('nav.profile')}</Link>
            <button type="button" onClick={onHomeVisit} className={tile()}><Home className="h-6 w-6" /> {t('common.homeVisit')}</button>
            <button type="button" onClick={onLogout} className={tile()}><LogOut className="h-6 w-6" /> {t('nav.logout')}</button>
          </div>
          <div className="mt-4 flex justify-center"><LanguageSelector /></div>
        </SheetContent>
      </Sheet>
    </>
  );
}

export default function AppShell({ children }) {
  const { t } = useI18n();
  const { logout } = useAuth();
  const { pathname } = useLocation();
  const { isOnline, pendingCount, isSyncing } = useSyncManager();
  const [user, setUser] = useState(null);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === 'true');
  const { features } = useCabinetFeatures();
  const [showLogout, setShowLogout] = useState(false);
  // La question des statistiques n'a de sens que si le cabinet les a activées.
  const askLogout = () => (features.epi_collection_enabled && user?.role !== 'user' ? setShowLogout(true) : logout());
  const [showOfflinePanel, setShowOfflinePanel] = useState(false);
  const [showAssistant, setShowAssistant] = useState(false);
  const mainRef = useRef(null);

  useEffect(() => {
    base44.auth.me().then((me) => {
      setUser(me);
      localStorage.setItem('fluxmed_cached_user', JSON.stringify(me));
    }).catch((error) => {
      console.error('Utilisateur non chargé :', error);
      // Hors connexion : dernier utilisateur connu de ce poste.
      try {
        setUser(JSON.parse(localStorage.getItem('fluxmed_cached_user') || 'null'));
      } catch { /* cache illisible : le menu reste sans nom */ }
    });
  }, []);

  // Une nouvelle page commence en haut, pas à la position de la précédente.
  useEffect(() => { mainRef.current?.scrollTo(0, 0); }, [pathname]);

  const toggleCollapsed = () => {
    localStorage.setItem(COLLAPSED_KEY, String(!collapsed));
    setCollapsed(!collapsed);
  };
  const ConnectionIcon = !isOnline ? WifiOff : isSyncing ? Cloud : Home;

  return (
    <div className="flex h-dvh w-full bg-background">
      <aside className="no-print hidden shrink-0 py-2 pl-2 md:block xl:py-4 xl:pl-4">
        <SideMenu user={user} collapsed={collapsed} onLogout={askLogout} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex h-16 shrink-0 items-center gap-2 px-4 lg:px-6">
          <Button
            variant="ghost"
            size="icon"
            className="hidden text-muted-foreground xl:inline-flex"
            onClick={toggleCollapsed}
            aria-label={t(collapsed ? 'nav.expand' : 'nav.collapse')}
            aria-expanded={!collapsed}
          >
            {collapsed ? <ChevronsRight /> : <ChevronsLeft />}
          </Button>

          {user && <CommandPalette />}

          <div className="ml-auto flex items-center gap-1 [&_svg]:!size-6">
            <Button
              variant={isOnline ? 'ghost' : 'destructive'}
              // Téléphone : dans « Menu », sauf hors connexion ou s'il reste des données à envoyer.
              className={cn(isOnline && pendingCount === 0 && 'hidden md:inline-flex')}
              onClick={() => setShowOfflinePanel(true)}
              aria-label={t(isOnline ? 'common.homeVisit' : 'common.offline')}
            >
              <ConnectionIcon />
              <span className="hidden md:inline">{t(isOnline ? 'common.homeVisit' : 'common.offline')}</span>
              {pendingCount > 0 && (
                <span className="tabular rounded-full bg-amber-300 px-2 text-xs font-bold text-amber-950">{pendingCount}</span>
              )}
            </Button>
            {features.ai_text_enabled && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setShowAssistant(!showAssistant)}
                aria-label="Assistant FluxMed"
                title="Assistant FluxMed"
                aria-pressed={showAssistant}
              >
                <Bot />
              </Button>
            )}
            {user && <NotificationBell />}
            <span className="hidden md:inline-flex"><LanguageSelector /></span>
          </div>
        </header>

        <main ref={mainRef} className="min-h-0 flex-1 overflow-y-auto">
          {children}
        </main>

        <PhoneBar user={user} onHomeVisit={() => setShowOfflinePanel(true)} onLogout={askLogout} />
      </div>

      <MedicalAssistant isOpen={showAssistant && features.ai_text_enabled} onClose={() => setShowAssistant(false)} />

      {showLogout && <ThinLogoutCollector isOpen onClose={() => setShowLogout(false)} onLogout={logout} />}
      <OfflineModePanel isOpen={showOfflinePanel} onClose={() => setShowOfflinePanel(false)} />
    </div>
  );
}
