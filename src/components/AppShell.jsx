import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity, BarChart3, BookOpen, Bot, Calendar, ChevronsLeft, ChevronsRight, Cloud, CreditCard, Home,
  LayoutDashboard, LogOut, Menu, MessageSquare, Package, Phone, Pill, Shield, UserCog, Users, WifiOff,
} from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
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

const NAV_GROUPS = [
  {
    items: [
      { label: 'nav.dashboard', path: 'Dashboard', icon: LayoutDashboard },
      { label: 'nav.agenda', path: 'Agenda', icon: Calendar },
      { label: 'nav.patients', path: 'Patients', icon: Users },
      { label: 'nav.messaging', path: 'Inbox', icon: MessageSquare },
    ],
  },
  {
    label: 'nav.group.care',
    items: [
      { label: 'dashboard.prescriptions', path: 'Prescriptions', icon: Pill },
      { label: 'nav.guard', path: 'Garde', icon: Phone },
    ],
  },
  {
    label: 'nav.group.management',
    items: [
      { label: 'nav.billing', path: 'Facturation', icon: CreditCard },
      { label: 'nav.stocks', path: 'Stock', icon: Package },
      { label: 'nav.statistics', path: 'Statistiques', icon: BarChart3 },
    ],
  },
  {
    label: 'nav.group.practice',
    items: [
      { label: 'nav.users', path: 'Utilisateurs', icon: UserCog, adminOnly: true },
      { label: 'nav.audit', path: 'Audit', icon: Activity, adminOnly: true },
      { label: 'nav.security', path: 'Securite', icon: Shield },
      { label: 'nav.documentation', path: 'Documentation', icon: BookOpen },
    ],
  },
];

const getInitials = (name) =>
  (name || '').split(/\s+/).map((word) => word[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();

function Navigation({ user, collapsed, onNavigate, onLogout }) {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const isAdmin = user?.role === 'admin';
  // « / » affiche le tableau de bord.
  const isActive = (path) => pathname === createPageUrl(path) || (path === 'Dashboard' && pathname === '/');
  const role = { admin: 'common.admin', editor: 'common.editor' }[user?.role] || 'common.reader';

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className={cn('flex h-16 shrink-0 items-center gap-2.5 px-5', collapsed && 'justify-center px-0')}>
        <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-sidebar-primary" aria-hidden="true">
          <path fill="currentColor" d="M8.5 2h7v6.5H22v7h-6.5V22h-7v-6.5H2v-7h6.5z" />
        </svg>
        {!collapsed && <span className="text-lg font-semibold text-white">FluxMed</span>}
      </div>

      <nav aria-label="FluxMed" className="flex-1 space-y-4 overflow-y-auto px-3 py-2 [scrollbar-color:hsl(var(--sidebar-accent))_transparent]">
        {NAV_GROUPS.map((group) => {
          const items = group.items.filter((item) => isAdmin || !item.adminOnly);
          return (
            <div key={group.label || 'main'}>
              {group.label && !collapsed && <p className="mb-1 px-3 text-sm text-sidebar-foreground/70">{t(group.label)}</p>}
              <ul className={cn('space-y-0.5', group.label && collapsed && 'border-t border-sidebar-border pt-4')}>
                {items.map(({ label, path, icon: Icon }) => (
                  <li key={path}>
                    <Link
                      to={createPageUrl(path)}
                      onClick={onNavigate}
                      title={t(label)}
                      aria-label={collapsed ? t(label) : undefined}
                      aria-current={isActive(path) ? 'page' : undefined}
                      className={cn(
                        'flex h-10 items-center gap-3 rounded-md px-3 text-[15px] lg:h-9 transition-colors hover:bg-sidebar-accent hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring',
                        isActive(path) && 'bg-sidebar-accent font-semibold text-white',
                        collapsed && 'justify-center px-0'
                      )}
                    >
                      <Icon className={cn('h-[18px] w-[18px] shrink-0', isActive(path) && 'text-sidebar-primary')} />
                      {!collapsed && <span className="truncate">{t(label)}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>

      {user && (
        <div className={cn('flex shrink-0 items-center gap-1 border-t border-sidebar-border p-3', collapsed && 'flex-col')}>
          <Link
            to={createPageUrl('ProfilMedecin')}
            onClick={onNavigate}
            title={t('nav.profile')}
            aria-current={isActive('ProfilMedecin') ? 'page' : undefined}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-md p-2 transition-colors hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-sidebar-accent text-sm font-semibold text-white">
              {getInitials(user.full_name)}
            </span>
            {!collapsed && (
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-sm font-medium text-white">{user.full_name}</span>
                <span className="block truncate text-xs">{t(role)}</span>
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={onLogout}
            title={t('nav.logout')}
            aria-label={t('nav.logout')}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-md transition-colors hover:bg-sidebar-accent hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <LogOut className="h-[18px] w-[18px]" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function AppShell({ children }) {
  const { t } = useI18n();
  const { logout } = useAuth();
  const { pathname } = useLocation();
  const { isOnline, pendingCount, isSyncing } = useSyncManager();
  const [user, setUser] = useState(null);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === 'true');
  const [showMenu, setShowMenu] = useState(false);
  const [showLogout, setShowLogout] = useState(false);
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
      <aside className={cn('no-print hidden shrink-0 lg:block', collapsed ? 'w-[68px]' : 'w-60')}>
        <Navigation user={user} collapsed={collapsed} onLogout={() => setShowLogout(true)} />
      </aside>

      <Sheet open={showMenu} onOpenChange={setShowMenu}>
        <SheetContent side="left" className="w-72 border-0 p-0 text-white">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">{t('nav.open')}</SheetDescription>
          <Navigation
            user={user}
            onNavigate={() => setShowMenu(false)}
            onLogout={() => { setShowMenu(false); setShowLogout(true); }}
          />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex h-16 shrink-0 items-center gap-2 border-b bg-card px-4 lg:pl-3 lg:pr-6">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setShowMenu(true)} aria-label={t('nav.open')}>
            <Menu />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="hidden text-muted-foreground lg:inline-flex"
            onClick={toggleCollapsed}
            aria-label={t(collapsed ? 'nav.expand' : 'nav.collapse')}
            aria-expanded={!collapsed}
          >
            {collapsed ? <ChevronsRight /> : <ChevronsLeft />}
          </Button>

          {user && <CommandPalette />}

          <div className="ml-auto flex items-center gap-1">
            <Button
              variant={isOnline ? 'ghost' : 'destructive'}
              onClick={() => setShowOfflinePanel(true)}
              aria-label={t(isOnline ? 'common.homeVisit' : 'common.offline')}
            >
              <ConnectionIcon />
              <span className="hidden md:inline">{t(isOnline ? 'common.homeVisit' : 'common.offline')}</span>
              {pendingCount > 0 && (
                <span className="tabular rounded bg-amber-300 px-1.5 text-xs font-semibold text-amber-950">{pendingCount}</span>
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowAssistant(!showAssistant)}
              aria-label="Assistant médical"
              title="Assistant médical"
              aria-pressed={showAssistant}
            >
              <Bot />
            </Button>
            {user && <NotificationBell />}
            <LanguageSelector />
          </div>
        </header>

        <main ref={mainRef} className="min-h-0 flex-1 overflow-y-auto">
          {children}
        </main>
      </div>

      <MedicalAssistant isOpen={showAssistant} onClose={() => setShowAssistant(false)} />

      {showLogout && <ThinLogoutCollector isOpen onClose={() => setShowLogout(false)} onLogout={logout} />}
      <OfflineModePanel isOpen={showOfflinePanel} onClose={() => setShowOfflinePanel(false)} />
    </div>
  );
}
