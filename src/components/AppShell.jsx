import React, { useState, useEffect, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { useI18n } from './i18n/i18nContext';
import MedicalAssistant from './agent/MedicalAssistant';
import ThinLogoutCollector from './thin/ThinLogoutCollector';
import OfflineModePanel from './offline/OfflineModePanel';
import { useSyncManager } from './offline/useSyncManager';
import SidebarNav from './shell/SidebarNav';
import AppHeader from './shell/AppHeader';
import MobileTabBar from './shell/MobileTabBar';
import MobileMoreSheet from './shell/MobileMoreSheet';
import performLogout from './shell/performLogout';
import { buildNav, findNavTitle } from './shell/navConfig';

const COLLAPSE_KEY = 'fluxmed_sidebar_collapsed';

export default function AppShell({ children, currentPageName }) {
  const { t } = useI18n();
  const [user, setUser] = useState(null);
  const [isCollapsed, setIsCollapsed] = useState(() => {
    const saved = localStorage.getItem(COLLAPSE_KEY);
    if (saved !== null) return saved === '1';
    return window.innerWidth < 1024;
  });
  const [showThinDialog, setShowThinDialog] = useState(false);
  const [showOfflinePanel, setShowOfflinePanel] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const { isOnline, pendingCount, isSyncing } = useSyncManager();

  useEffect(() => {
    base44.auth.me()
      .then((userData) => {
        setUser(userData);
        localStorage.setItem('fluxmed_cached_user', JSON.stringify(userData));
      })
      .catch((error) => {
        console.error('Erreur chargement utilisateur:', error);
        try {
          const cachedUser = JSON.parse(localStorage.getItem('fluxmed_cached_user') || 'null');
          if (cachedUser) setUser(cachedUser);
        } catch {}
      });
  }, []);

  const toggleSidebar = useCallback(() => {
    setIsCollapsed((c) => {
      localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
      return !c;
    });
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (e.key === '[' && !e.metaKey && !e.ctrlKey && tag !== 'INPUT' && tag !== 'TEXTAREA' && !e.target?.isContentEditable) {
        toggleSidebar();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleSidebar]);

  const isAdmin = user?.role === 'admin';
  const nav = buildNav(t);
  const title = findNavTitle(nav, currentPageName) || t(currentPageName.toLowerCase()) || currentPageName;
  const sync = { isOnline, pendingCount, isSyncing };
  const openLogout = () => setShowThinDialog(true);
  const moreActive = ![...nav.primary].some(i => i.path === currentPageName);

  return (
    <div className="h-screen w-full bg-background flex overflow-hidden">
      <SidebarNav
        nav={nav}
        currentPageName={currentPageName}
        collapsed={isCollapsed}
        onToggle={toggleSidebar}
        isAdmin={isAdmin}
        user={user}
        adminLabel={t('nav.administration')}
      />

      <div className="flex-1 min-w-0 flex flex-col h-screen">
        <AppHeader
          title={title}
          user={user}
          t={t}
          sync={sync}
          onOpenOffline={() => setShowOfflinePanel(true)}
          onLogout={openLogout}
        />
        <main className="flex-1 overflow-y-auto bg-background pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
          <div key={currentPageName} className="h-full animate-page-in">
            {children}
          </div>
        </main>
      </div>

      <MobileTabBar
        items={nav.primary}
        currentPageName={currentPageName}
        onMore={() => setShowMore(true)}
        moreActive={moreActive}
      />
      <MobileMoreSheet
        open={showMore}
        onOpenChange={setShowMore}
        nav={nav}
        currentPageName={currentPageName}
        isAdmin={isAdmin}
        adminLabel={t('nav.administration')}
        sync={sync}
        onOpenOffline={() => setShowOfflinePanel(true)}
        onLogout={openLogout}
      />

      <MedicalAssistant />

      {showThinDialog && (
        <ThinLogoutCollector
          isOpen={showThinDialog}
          onClose={() => setShowThinDialog(false)}
          onLogout={performLogout}
        />
      )}

      <OfflineModePanel
        isOpen={showOfflinePanel}
        onClose={() => setShowOfflinePanel(false)}
      />
    </div>
  );
}