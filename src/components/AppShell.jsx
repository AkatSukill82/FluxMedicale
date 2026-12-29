import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity, Bandage, BarChart3, BookOpen, Bot, Calendar, Cloud, CreditCard, Ellipsis, HeartPulse, Home, LayoutDashboard, LogOut, Mail,
  MessageSquare, MessageSquarePlus, Package, Phone, Settings, Shield, UserCog, Users, WifiOff,
} from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { lazyPage, OnDemand, preloadPages } from '@/lib/lazyPage';
import TemplateLibrary from '@/components/consultation-templates/loadLibrary';
import { glide } from '@/lib/motion';
import { usePanelRequest } from '@/lib/panels';
import { openRecordAssistant } from './agent/recordAssistant';
import { cn } from '@/lib/utils';
import { isDoctorAccount, isNurse, postOf } from '@/lib/staff';
import { APP_VERSION, isVersionSeen } from '@/lib/version';
import { createPageUrl } from '@/utils';
import { canOpenPage } from '@/lib/routePermissions';
import { PERMISSIONS, usePermissions } from './auth/RBACGuard';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useI18n } from './i18n/i18nContext';
import { LANGUAGES, COLON } from '@/i18n/language';
import CommandPalette from './CommandPalette';
import PracticeCatchUp from './cabinet/PracticeCatchUp';
import Logo from './Logo';
import CardWatcher from './eid/CardWatcher';
import NotificationBell from './notifications/NotificationBell';
import PatientSearch from './patients/PatientSearch';
import DisplayModeControl from './settings/DisplayModeControl';
import TextSizeControl from './settings/TextSizeControl';
import { useSyncManager } from './offline/useSyncManager';

const MedicalAssistant = lazyPage(() => import('./agent/MedicalAssistant'));
const BarometerReminder = lazyPage(() => import('./barometers/BarometerReminder'));
const FeedbackDialog = lazyPage(() => import('./feedback/FeedbackDialog'));
const OfflineModePanel = lazyPage(() => import('./offline/OfflineModePanel'));
const ThinLogoutCollector = lazyPage(() => import('./thin/ThinLogoutCollector'));

/** Ce dont le médecin se sert chaque jour. Le reste est derrière « Plus ». */
const MAIN_ITEMS = [
  { label: 'nav.home', path: 'Dashboard', icon: LayoutDashboard },
  { label: 'nav.patients', path: 'Patients', icon: Users },
  { label: 'nav.agenda', path: 'Agenda', icon: Calendar },
  { label: 'nav.care', path: 'Soins', icon: Bandage },
  { label: 'nav.billing', path: 'Facturation', icon: CreditCard },
  { label: 'nav.letters', path: 'Lettres', icon: Mail },
  { label: 'nav.messaging', path: 'Inbox', icon: MessageSquare },
];
const MORE_ITEMS = [
  { label: 'nav.services', path: 'Services', icon: HeartPulse },
  { label: 'nav.guard', path: 'Garde', icon: Phone },
  { label: 'nav.stocks', path: 'Stock', icon: Package },
  { label: 'nav.statistics', path: 'Statistiques', icon: BarChart3 },
  { label: 'nav.users', path: 'Utilisateurs', icon: UserCog },
  { label: 'nav.audit', path: 'Audit', icon: Activity },
  { label: 'nav.security', path: 'Securite', icon: Shield },
  { label: 'nav.documentation', path: 'Documentation', icon: BookOpen },
];
// Toujours sous le pouce sur téléphone.
const PHONE_COUNT = 4;

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring';

const getInitials = (name) =>
  (name || '').split(/\s+/).map((word) => word[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();

function useIsActive() {
  const { pathname } = useLocation();
  // « / » affiche l'accueil.
  return (path) => pathname === createPageUrl(path) || (path === 'Dashboard' && pathname === '/');
}

/** Ordre du menu : la page suivante arrive d'en bas, la précédente d'en haut. */
const PAGE_ORDER = [...MAIN_ITEMS, ...MORE_ITEMS].map(({ path }) => createPageUrl(path));
const rankOf = (pathname) => {
  if (pathname === '/') return 0;
  const index = PAGE_ORDER.indexOf(pathname);
  return index < 0 ? PAGE_ORDER.length : index;
};

/**
 * Changement de page : le contenu glisse à sa place, dans le sens du menu (vertical à
 * gauche de l'écran, horizontal en bas du téléphone). Un dossier s'ouvre vers la droite
 * et se referme vers la gauche.
 */
function usePageMotion(ref) {
  const { pathname, search } = useLocation();
  const patient = new URLSearchParams(search).get('patient');
  const previous = useRef(null);

  useLayoutEffect(() => {
    const from = previous.current;
    const to = { rank: rankOf(pathname), patient };
    previous.current = to;
    if (!from) return;
    if (from.rank !== to.rank) {
      const distance = to.rank > from.rank ? 20 : -20;
      const menuBelow = window.matchMedia('(max-width: 767px)').matches;
      glide(ref.current, { [menuBelow ? 'x' : 'y']: distance, fade: true });
    } else if (from.patient !== to.patient) {
      glide(ref.current, { x: to.patient ? 24 : -24, fade: true });
    }
  }, [pathname, patient, ref]);
}

/**
 * Pastille rose de la page affichée. Elle glisse depuis la page quittée. `memory`
 * garde la place mesurée au départ : la taille des lettres ou de l'écran a pu changer entre-temps.
 */
function ActivePill({ memory, className }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const pill = ref.current;
    const from = memory.current;
    const to = pill.getBoundingClientRect();
    // Largeur nulle : menu caché à cette taille d'écran.
    if (from?.width && to.width) glide(pill, { x: from.left - to.left, y: from.top - to.top, duration: 320 });
    return () => { memory.current = pill.getBoundingClientRect(); };
  }, [memory]);
  return <span ref={ref} aria-hidden="true" className={cn('absolute inset-0 bg-blush', className)} />;
}

const railItem = (active) => cn(
  'relative flex w-full flex-col items-center justify-center gap-1 rounded-[1.375rem] text-[0.8125rem] leading-none transition-colors duration-150',
  active ? 'font-medium text-blue-900' : 'text-white/75 hover:text-white',
  FOCUS
);
/** L'icône et le nom restent au-dessus de la pastille, même quand elle passe. */
const ABOVE_PILL = 'relative z-10';

/** Numéro de version. La pastille reste tant que ses nouveautés n'ont pas été ouvertes sur cet appareil. */
function VersionLink({ className, children }) {
  const { t } = useI18n();
  const isHere = useIsActive()('Nouveautes');
  const isNew = !isHere && !isVersionSeen();
  return (
    <Link
      to={createPageUrl('Nouveautes')}
      aria-current={isHere ? 'page' : undefined}
      aria-label={`${t('nav.version')} ${APP_VERSION}, ${t(isNew ? 'nav.unread' : 'nav.whatsNew')}`}
      className={cn('tabular flex h-10 items-center justify-center', FOCUS, className)}
    >
      <span className="relative">
        {children} {APP_VERSION}
        {/* À côté du texte, sans le décentrer. */}
        {isNew && <span aria-hidden="true" className="absolute -right-3 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-blush-deep" />}
      </span>
    </Link>
  );
}

/** Combien de pages tiennent dans le menu, « Plus » compris : un téléphone couché ou de grandes lettres en montrent moins. */
function useRoomFor(total) {
  const nav = useRef(null);
  const [count, setCount] = useState(total);
  useLayoutEffect(() => {
    const measure = () => {
      const row = 2.875 * parseFloat(getComputedStyle(document.documentElement).fontSize);
      setCount(Math.max(2, Math.min(total, Math.floor(nav.current.clientHeight / row) - 1)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav.current);
    return () => observer.disconnect();
  }, [total]);
  return [nav, count];
}

/** Menu de côté : une icône et son nom, puis « Plus », le compte et la version. */
function SideRail({ user, items: mainItems, moreItems: otherItems, account }) {
  const [nav, count] = useRoomFor(mainItems.length);
  const items = mainItems.slice(0, count);
  const moreItems = [...mainItems.slice(count), ...otherItems];
  const { t } = useI18n();
  const isActive = useIsActive();
  const [open, setOpen] = useState(null); // 'more' ou 'account'
  const panel = (name) => ({ open: open === name, onOpenChange: (next) => setOpen(next ? name : null) });
  const closeOnLink = (event) => event.target.closest('a') && setOpen(null);
  const pill = useRef(null);
  const inMore = moreItems.some(({ path }) => isActive(path));

  return (
    <div className="flex h-full w-[7.25rem] flex-col items-center gap-2.5 py-3 pl-3 md:short:py-2 md:short:pl-2">
      <Logo className="h-12 w-12 shrink-0 short:hidden" />
      <div className="flex min-h-0 w-full flex-1 flex-col rounded-[2rem] bg-menu p-2">
        <nav ref={nav} aria-label="FluxMed" className="min-h-0 flex-1">
          <ul className="flex h-full flex-col gap-0.5">
            {items.map(({ label, path, icon: Icon }) => {
              const active = isActive(path);
              return (
                <li key={path} className="flex max-h-[4.5rem] min-h-[2.75rem] flex-1">
                  <Link to={createPageUrl(path)} aria-current={active ? 'page' : undefined} className={railItem(active)}>
                    {active && <ActivePill memory={pill} className="rounded-[1.375rem]" />}
                    <Icon className={cn('h-5 w-5', ABOVE_PILL)} />
                    <span className={ABOVE_PILL}>{t(label)}</span>
                  </Link>
                </li>
              );
            })}
            <li className="flex max-h-[4.5rem] min-h-[2.75rem] flex-1">
              <Popover {...panel('more')}>
                <PopoverTrigger className={railItem(inMore)}>
                  {inMore && <ActivePill memory={pill} className="rounded-[1.375rem]" />}
                  <Ellipsis className={cn('h-5 w-5', ABOVE_PILL)} />
                  <span className={ABOVE_PILL}>{t('nav.more')}</span>
                </PopoverTrigger>
                <PopoverContent side="right" align="center" className="max-h-[calc(100dvh-1.5rem)] w-96 overflow-y-auto rounded-2xl p-3" onClick={closeOnLink}><PageTiles items={moreItems} /></PopoverContent>
              </Popover>
            </li>
          </ul>
        </nav>

        {user && (
          <Popover {...panel('account')}>
            <PopoverTrigger
              aria-label={`${t('nav.settings')}${COLON}${user.full_name || ''}`}
              className={cn('mx-auto mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-full bg-blush text-sm font-semibold text-blue-900', FOCUS)}
            >
              {getInitials(user.full_name)}
            </PopoverTrigger>
            <PopoverContent side="right" align="end" className="max-h-[calc(100dvh-1.5rem)] w-80 overflow-y-auto rounded-2xl p-4" onClick={closeOnLink}>{account}</PopoverContent>
          </Popover>
        )}
        {/* Sur un téléphone couché, elle reste dans le compte. */}
        <VersionLink className="shrink-0 rounded-full text-[0.8125rem] text-white/75 hover:text-white short:hidden">v</VersionLink>
      </div>
    </div>
  );
}

function PageTiles({ items }) {
  const { t } = useI18n();
  const isActive = useIsActive();
  return (
    <div className="grid grid-cols-3 gap-2">
      {items.map(({ label, path, icon: Icon }) => (
        <Link
          key={path}
          to={createPageUrl(path)}
          aria-current={isActive(path) ? 'page' : undefined}
          className={cn(
            'flex min-h-[5rem] flex-col items-center justify-center gap-2 rounded-xl bg-secondary px-1 text-center text-sm leading-tight transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            isActive(path) && 'bg-blush hover:bg-blush'
          )}
        >
          <Icon className="h-5 w-5" /> {t(label)}
        </Link>
      ))}
    </div>
  );
}

/** Compte, taille des lettres, langue, visite à domicile et déconnexion. */
function AccountPanel({ user, onHomeVisit, onLogout }) {
  const { t, locale, setLocale } = useI18n();
  const role = { admin: 'common.admin', editor: 'common.editor', infirmier: 'common.nurse', secretaire: 'common.secretary' }[postOf(user)] || 'common.medicalSecretary';

  return (
    <div className="space-y-4">
      <div className="leading-tight">
        <p className="break-words text-lg font-semibold">{user?.full_name}</p>
        <p className="text-sm text-muted-foreground">{t(role)}</p>
      </div>
      <div>
        <p className="mb-1.5 text-sm text-muted-foreground">{t('nav.textSize')}</p>
        <TextSizeControl />
      </div>
      <div>
        <p className="mb-1.5 text-sm text-muted-foreground">{t('nav.display')}</p>
        <DisplayModeControl />
      </div>
      <div>
        <p className="mb-1.5 text-sm text-muted-foreground">{t('nav.language')}</p>
        <div role="group" aria-label={t('nav.language')} className="flex gap-1 rounded-full bg-secondary p-1">
          {LANGUAGES.map(([code, name]) => (
            <button
              key={code}
              type="button"
              lang={code}
              translate="no"
              aria-pressed={locale === code}
              onClick={() => setLocale(code)}
              className={cn('min-h-10 flex-1 rounded-full px-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', locale === code && 'bg-card font-medium')}
            >
              {name}
            </button>
          ))}
        </div>
        {locale === 'en' && <p className="mt-1.5 text-sm text-muted-foreground">Les documents s&apos;impriment aussi en anglais. Une mutuelle ou un employeur peut demander le français ou le néerlandais.</p>}
      </div>
      <div className="grid gap-2">
        <Button asChild variant="secondary" className="justify-start">
          <Link to={createPageUrl('ProfilMedecin')}><Settings /> {t('nav.settings')}</Link>
        </Button>
        <Button variant="secondary" className="justify-start" onClick={onHomeVisit}><Home /> {t('common.homeVisit')}</Button>
        <Button variant="secondary" className="justify-start" onClick={onLogout}><LogOut /> {t('nav.logout')}</Button>
      </div>
      <VersionLink className="rounded-full text-sm text-muted-foreground hover:text-foreground">FluxMed, {t('nav.version').toLowerCase()}</VersionLink>
    </div>
  );
}

/** Téléphone : quatre pages au pouce, les autres et le compte dans « Plus ». */
function PhoneBar({ items, more, account }) {
  const { t } = useI18n();
  const isActive = useIsActive();
  const [open, setOpen] = useState(false);
  const pill = useRef(null);
  const inBar = items.some(({ path }) => isActive(path));
  const cell = (active) => cn(
    'relative flex min-h-[3.25rem] min-w-0 flex-col items-center justify-center gap-1 rounded-full text-[0.75rem] leading-none transition-colors duration-150 short:min-h-11 sm:short:flex-row sm:short:gap-2',
    FOCUS,
    active ? 'font-medium text-blue-900' : 'text-white/75'
  );

  return (
    <>
      <nav aria-label="FluxMed" className="no-print shrink-0 px-2 pt-1 [padding-bottom:max(0.5rem,calc(env(safe-area-inset-bottom,0px)-0.75rem))] md:hidden">
        <div className="grid grid-cols-[1fr_1fr_1fr_1.35fr_1fr] gap-0.5 rounded-full bg-menu p-1">
          {items.map(({ label, path, icon: Icon }) => (
            <Link key={path} to={createPageUrl(path)} aria-current={isActive(path) ? 'page' : undefined} className={cell(isActive(path))}>
              {isActive(path) && <ActivePill memory={pill} className="rounded-full" />}
              <Icon className={cn('h-5 w-5', ABOVE_PILL)} />
              <span className={ABOVE_PILL}>{t(label)}</span>
            </Link>
          ))}
          <button type="button" onClick={() => setOpen(true)} aria-label={t('nav.open')} className={cell(!inBar)}>
            {!inBar && <ActivePill memory={pill} className="rounded-full" />}
            <Ellipsis className={cn('h-5 w-5', ABOVE_PILL)} />
            <span className={ABOVE_PILL}>{t('nav.more')}</span>
          </button>
        </div>
      </nav>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[92dvh] overflow-y-auto rounded-t-3xl border-0 p-4 pb-[max(2rem,env(safe-area-inset-bottom,0px))] md:hidden">
          <SheetTitle className="flex h-9 items-center gap-3 text-xl"><Logo className="h-9 w-9" /> FluxMed</SheetTitle>
          <SheetDescription className="sr-only">{t('nav.open')}</SheetDescription>
          {/* Un lien ferme le panneau ; la taille des lettres et la langue le laissent ouvert. */}
          <div className="mt-4 space-y-5" onClick={(event) => event.target.closest('a') && setOpen(false)}>
            {more}
            {account}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

export default function AppShell({ children }) {
  const { t } = useI18n();
  const { logout } = useAuth();
  const { pathname, search } = useLocation();
  const isActive = useIsActive();
  const isPatientList = isActive('Patients') && !new URLSearchParams(search).has('patient');
  const { isOnline, pendingCount, isSyncing } = useSyncManager();
  const [user, setUser] = useState(null);
  const { features } = useCabinetFeatures();
  const [showLogout, setShowLogout] = useState(false);
  // La question des statistiques n'a de sens que si le cabinet les a activées.
  const askLogout = () => (features.epi_collection_enabled && isDoctorAccount(user) ? setShowLogout(true) : logout());
  const [showOfflinePanel, setShowOfflinePanel] = useState(false);
  const [showAssistant, setShowAssistant] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  usePanelRequest('feedback', setShowFeedback);
  usePanelRequest('domicile', setShowOfflinePanel);
  usePanelRequest('assistant', setShowAssistant);
  const mainRef = useRef(null);

  // La visite à domicile sert justement quand le réseau manque : elle est chargée avant, avec les modèles.
  useEffect(() => preloadPages([OfflineModePanel, FeedbackDialog, TemplateLibrary]), []);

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
  usePageMotion(mainRef);

  const { hasPermission } = usePermissions(user);
  const canSearch = !!user && hasPermission(PERMISSIONS.VIEW_PATIENTS);
  const openOffline = () => setShowOfflinePanel(true);
  const account = <AccountPanel user={user} onHomeVisit={openOffline} onLogout={askLogout} />;
  // Un menu qui mène à « accès refusé » ne sert à rien.
  // Le médecin retrouve les soins dans chaque dossier : la liste du jour est l'outil de l'infirmière.
  const canOpen = ({ path }) => !!user && canOpenPage(path, hasPermission) && (path !== 'Soins' || isNurse(user));
  const mainItems = MAIN_ITEMS.filter(canOpen);
  const moreItems = MORE_ITEMS.filter(canOpen);
  // Un téléphone couché n'a pas la hauteur pour tout le menu : les mêmes pages que debout, le reste dans « Plus ».

  return (
    <div className="fond-app cadre flex h-dvh w-full">
      <div className="flex min-w-0 flex-1 overflow-hidden bg-background md:rounded-[2rem]">
        <aside className="no-print hidden shrink-0 md:block">
          <SideRail user={user} items={mainItems} moreItems={moreItems} account={account} />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* La recherche est au milieu, sur le même axe que les pages. */}
          <header className="no-print flex h-[3.75rem] shrink-0 items-center gap-2 px-4 pt-1 short:h-[3.25rem] md:grid md:grid-cols-[1fr_minmax(0,24rem)_1fr] lg:px-6">
            {/* L'accueil et la liste des patients ont déjà leur recherche. */}
            {canSearch && !isActive('Dashboard') && !isPatientList && <PatientSearch className="w-full max-w-sm md:col-start-2" />}

            <div className="ml-auto flex items-center gap-1 md:col-start-3">
              {(!isOnline || pendingCount > 0) && (
                <Button
                  variant={isOnline ? 'secondary' : 'destructive'}
                  onClick={openOffline}
                  aria-label={t(isOnline ? 'common.homeVisit' : 'common.offline')}
                >
                  {isOnline ? <Cloud className={cn(isSyncing && 'animate-pulse')} /> : <WifiOff />}
                  <span className="hidden sm:inline">{t(isOnline ? 'common.homeVisit' : 'common.offline')}</span>
                  {pendingCount > 0 && (
                    <span className="tabular rounded-full bg-amber-200 px-2 text-xs font-medium text-amber-950">{pendingCount}</span>
                  )}
                </Button>
              )}
              {features.ai_text_enabled && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => { if (showAssistant || !openRecordAssistant()) setShowAssistant(!showAssistant); }}
                  aria-label="Assistant FluxMed"
                  title="Assistant FluxMed"
                  aria-pressed={showAssistant}
                >
                  <Bot />
                </Button>
              )}
              {user && (
                <Button variant="ghost" className="px-3" onClick={() => setShowFeedback(true)} aria-label={t('nav.feedback')}>
                  <MessageSquarePlus /> <span className="hidden sm:inline">{t('nav.feedback')}</span>
                </Button>
              )}
              {user && <NotificationBell />}
            </div>
          </header>

          {/* La barre de défilement prend la même place des deux côtés : la page reste au milieu et ne bouge pas quand elle apparaît.
              `data-full` : page qui remplit la hauteur et défile elle-même. */}
          <main ref={mainRef} className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable_both-edges] has-[[data-full]]:[scrollbar-gutter:auto]">
            {children}
          </main>

          <PhoneBar items={mainItems.slice(0, PHONE_COUNT)} more={<PageTiles items={[...mainItems.slice(PHONE_COUNT), ...moreItems]} />} account={account} />
        </div>
      </div>

      {user && <CommandPalette />}
      {user && <PracticeCatchUp />}
      {isOnline && user && hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA) && <OnDemand panel={BarometerReminder} isOpen user={user} />}
      {user && <OnDemand panel={FeedbackDialog} isOpen={showFeedback} user={user} open={showFeedback} onOpenChange={setShowFeedback} />}
      {canSearch && hasPermission(PERMISSIONS.CREATE_PATIENTS) && <CardWatcher />}
      <OnDemand panel={MedicalAssistant} isOpen={showAssistant && features.ai_text_enabled} onClose={() => setShowAssistant(false)} />

      {showLogout && <OnDemand panel={ThinLogoutCollector} isOpen onClose={() => setShowLogout(false)} onLogout={logout} />}
      <OnDemand panel={OfflineModePanel} isOpen={showOfflinePanel} onClose={() => setShowOfflinePanel(false)} />
    </div>
  );
}
