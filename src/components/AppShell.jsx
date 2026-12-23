import React, { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import {
  LayoutDashboard,
  Calendar,
  CreditCard,
  Activity,
  Shield,
  LogOut,
  User as UserIcon,
  Stethoscope,
  Users,
  ChevronsLeft,
  ChevronsRight,
  MessageSquare,
  Package,
  BarChart3,
  WifiOff,
  Cloud,
  Home,
  Phone,
  BookOpen,
  Pill,
} from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

import LanguageSelector from './i18n/LanguageSelector';
import { useI18n } from './i18n/i18nContext';
import MedicalAssistant from './agent/MedicalAssistant';
import CommandPalette from './CommandPalette';
import NotificationBell from './notifications/NotificationBell';
import ThinLogoutCollector from './thin/ThinLogoutCollector';
import OfflineModePanel from './offline/OfflineModePanel';
import { useSyncManager } from './offline/useSyncManager';




export default function AppShell({ children, currentPageName }) {
  const { t } = useI18n();
  const [user, setUser] = useState(null);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [showThinDialog, setShowThinDialog] = useState(false);
  const [showOfflinePanel, setShowOfflinePanel] = useState(false);
  const location = useLocation();
  const { logout } = useAuth();
  const { isOnline, pendingCount, isSyncing } = useSyncManager();

  useEffect(() => {
    loadUser();
  }, []);

  const loadUser = async () => {
    try {
      const userData = await base44.auth.me();
      setUser(userData);
      // Cache user for offline use
      localStorage.setItem('fluxmed_cached_user', JSON.stringify(userData));
    } catch (error) {
      console.error('Erreur chargement utilisateur:', error);
      // Fallback to cached user when offline
      try {
        const cachedUser = JSON.parse(localStorage.getItem('fluxmed_cached_user') || 'null');
        if (cachedUser) setUser(cachedUser);
      } catch {}
    }
  };

  const handleLogoutClick = () => setShowThinDialog(true);

  // AuthContext.logout efface d'abord les données de santé gardées sur le poste.
  // Les factures en attente ne sont pas marquées « envoyées » ici : MyCareNet
  // n'est pas connecté, elles disparaîtraient de la liste sans jamais partir.
  const handleLogout = () => logout();

  const isAdmin = user?.role === 'admin';

  // Navigation reduite au quotidien du medecin. Les ecrans retires ne sont pas
  // perdus : leur logique vit dans src/components/ et sera rebranchee en onglet
  // dans la page qui la concerne (dossier patient, Facturation, Prescriptions...).
  const navigationItems = [
        { title: t('nav.dashboard'), path: 'Dashboard', icon: LayoutDashboard },
        { title: t('nav.patients'), path: 'Patients', icon: Users },
        { title: t('nav.agenda'), path: 'Agenda', icon: Calendar },
        { title: t('nav.messaging'), path: 'Inbox', icon: MessageSquare },
        { title: t('dashboard.prescriptions'), path: 'Prescriptions', icon: Pill },
        { title: t('nav.billing'), path: 'Facturation', icon: CreditCard },
        { title: t('nav.guard'), path: 'Garde', icon: Phone },
        { title: t('nav.stocks'), path: 'Stock', icon: Package },
        { title: t('nav.statistics'), path: 'Statistiques', icon: BarChart3 },
        { title: t('nav.documentation'), path: 'Documentation', icon: BookOpen },
      ];

  const adminNavItems = [
    { title: t('nav.users'), path: 'Utilisateurs', icon: Users, adminOnly: true },
    { title: t('nav.audit'), path: 'Audit', icon: Activity, adminOnly: true },
    { title: t('nav.security'), path: 'Securite', icon: Shield },
  ].filter((item) => isAdmin || !item.adminOnly);

  const profileNavItem = { title: t('nav.profile'), path: 'ProfilMedecin', icon: UserIcon };

  // Correspondance exacte : avec includes(), une page dont le nom en contient un
  // autre allumait deux entrées. « / » affiche le tableau de bord.
  const isActive = (path) => location.pathname === createPageUrl(path)
    || (path === 'Dashboard' && location.pathname === '/');

  const pageTitle = [...navigationItems, ...adminNavItems, profileNavItem]
    .find((item) => item.path === currentPageName)?.title || currentPageName;

  return (
    <SidebarProvider>
      <div className="h-screen w-full bg-background flex">
        <Sidebar
        className={cn(
          "border-r no-print transition-all duration-200 bg-card text-foreground",
          isCollapsed ? "w-16" : "w-60"
        )}
        >
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel className={cn("text-base font-semibold text-foreground flex items-center gap-2.5 px-4 py-5", isCollapsed && "justify-center")}>
                <Stethoscope className="w-6 h-6 flex-shrink-0 text-foreground" />
                <motion.span animate={{ opacity: isCollapsed ? 0 : 1, width: isCollapsed ? 0 : 'auto' }} className="overflow-hidden tracking-tight">FluxMed</motion.span>
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {navigationItems.map((item) => (
                    <SidebarMenuItem key={item.path} className="relative">
                       {isActive(item.path) && (
                        <motion.div
                          layoutId="active-nav-indicator"
                          className="absolute left-0 top-0 h-full w-1 bg-primary rounded-r-full"
                        />
                      )}
                      <SidebarMenuButton asChild>
                        <Link 
                          to={createPageUrl(item.path)} 
                          className={cn(
                            "flex items-center gap-3 justify-start text-muted-foreground hover:text-foreground hover:bg-secondary",
                            isActive(item.path) && "bg-secondary text-foreground"
                          )} 
                          title={item.title}
                          aria-current={isActive(item.path) ? 'page' : undefined}
                        >
                          <item.icon className="w-5 h-5 flex-shrink-0" />
                           <motion.span animate={{ opacity: isCollapsed ? 0 : 1, width: isCollapsed ? 0 : 'auto' }} className="overflow-hidden whitespace-nowrap">{item.title}</motion.span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
                 {adminNavItems.length > 0 && (
                  <>
                    <p className={cn("text-xs font-semibold text-muted-foreground uppercase tracking-wider px-4 mt-6 mb-2", isCollapsed && "text-center")}>{isCollapsed ? "ADM" : t('nav.administration')}</p>
                    <SidebarMenu>
                      {adminNavItems.map((item) => (
                         <SidebarMenuItem key={item.path} className="relative">
                          {isActive(item.path) && (
                            <motion.div
                              layoutId="active-nav-indicator"
                              className="absolute left-0 top-0 h-full w-1 bg-primary rounded-r-full"
                            />
                          )}
                          <SidebarMenuButton asChild>
                            <Link 
                              to={createPageUrl(item.path)} 
                              className={cn(
                                "flex items-center gap-3 justify-start text-muted-foreground hover:text-foreground hover:bg-secondary",
                                isActive(item.path) && "bg-secondary text-foreground"
                              )} 
                              title={item.title}
                          aria-current={isActive(item.path) ? 'page' : undefined}
                            >
                              <item.icon className="w-5 h-5 flex-shrink-0" />
                              <motion.span animate={{ opacity: isCollapsed ? 0 : 1, width: isCollapsed ? 0 : 'auto' }} className="overflow-hidden whitespace-nowrap">{item.title}</motion.span>
                            </Link>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      ))}
                    </SidebarMenu>
                  </>
                )}
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter className="border-t border-border p-4 flex flex-col items-center">
             <SidebarMenu>
                <SidebarMenuItem className="w-full relative">
                  {isActive(profileNavItem.path) && (
                    <motion.div
                      layoutId="active-nav-indicator"
                      className="absolute left-0 top-0 h-full w-1 bg-primary rounded-r-full"
                    />
                  )}
                  <SidebarMenuButton asChild>
                    <Link 
                      to={createPageUrl(profileNavItem.path)} 
                      className={cn(
                        "flex items-center gap-3 justify-start w-full text-muted-foreground hover:text-foreground hover:bg-secondary",
                        isActive(profileNavItem.path) && "bg-secondary text-foreground"
                      )} 
                      title={profileNavItem.title}
                    >
                      <UserIcon className="w-5 h-5 flex-shrink-0" />
                      <motion.span animate={{ opacity: isCollapsed ? 0 : 1, width: isCollapsed ? 0 : 'auto' }} className="overflow-hidden whitespace-nowrap">{profileNavItem.title}</motion.span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
             </SidebarMenu>
             <Button variant="ghost" size="icon" className="mt-4 text-muted-foreground hover:text-foreground hover:bg-secondary" onClick={() => setIsCollapsed(!isCollapsed)} aria-label={isCollapsed ? 'Déplier le menu' : 'Replier le menu'} aria-expanded={!isCollapsed}>
                {isCollapsed ? <ChevronsRight /> : <ChevronsLeft />}
             </Button>
          </SidebarFooter>
        </Sidebar>

        <div className="flex-1 flex flex-col h-screen overflow-hidden">
          <header className="flex-shrink-0 bg-card border-b z-10 no-print">
            <div className="flex items-center justify-between px-6 h-14">
              <div className="flex items-center gap-4">
                <SidebarTrigger className="lg:hidden" />
                <h1 className="text-sm font-medium text-foreground">
                  {pageTitle}
                </h1>
              </div>
              
              {/* Bouton Mode Hors-ligne */}
              <Button
                variant={isOnline ? "outline" : "destructive"}
                size="sm"
                onClick={() => setShowOfflinePanel(true)}
                className={cn(
                  "gap-2",
                  !isOnline && "animate-pulse",
                  pendingCount > 0 && isOnline && "border-yellow-400 bg-yellow-50"
                )}
              >
                {isOnline ? (
                  isSyncing ? (
                    <Cloud className="w-4 h-4 animate-spin" />
                  ) : (
                    <Home className="w-4 h-4" />
                  )
                ) : (
                  <WifiOff className="w-4 h-4" />
                )}
                <span className="hidden sm:inline">
                  {isOnline ? t('common.homeVisit') : t('common.offline')}
                </span>
                {pendingCount > 0 && (
                  <span className="ml-1 px-1.5 py-0.5 bg-yellow-500 text-white text-xs rounded-full">
                    {pendingCount}
                  </span>
                )}
              </Button>
              
              {user && (
              <div className="flex items-center gap-3">
                  <CommandPalette />
                  <NotificationBell />
                  <LanguageSelector />

                <Link 
                  to={createPageUrl('ProfilMedecin')}
                  className="text-right hidden md:block hover:bg-secondary rounded-lg px-3 py-2 transition-colors cursor-pointer"
                >
                  <p className="text-sm font-medium text-foreground">
                    {(user.role === 'admin' || user.role === 'editor') ? 'Dr.' : ''} {user.full_name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t('common.connected')} • {user.role === 'admin' ? 'ADMIN' : user.role === 'editor' ? t('common.editor') : t('common.reader')}
                  </p>
                </Link>

                <Button
                                        variant="ghost"
                                        size="icon"
                                        onClick={handleLogoutClick}
                  aria-label="Se déconnecter"
                  title="Se déconnecter"
                  className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                >
                  <LogOut className="w-5 h-5" />
                </Button>
              </div>
              )}
            </div>
          </header>

          <main className="flex-1 overflow-y-auto bg-background">
            {children}
          </main>
        </div>
      </div>

      <MedicalAssistant />

                {showThinDialog && (
                  <ThinLogoutCollector
                    isOpen={showThinDialog}
                    onClose={() => setShowThinDialog(false)}
                    onLogout={handleLogout}
                  />
                )}

                <OfflineModePanel
                  isOpen={showOfflinePanel}
                  onClose={() => setShowOfflinePanel(false)}
                />
              </SidebarProvider>
  );
}