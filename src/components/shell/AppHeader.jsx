import React from "react";
import CommandPalette from "../CommandPalette";
import NotificationBell from "../notifications/NotificationBell";
import LanguageSelector from "../i18n/LanguageSelector";
import ThemeSwitcher from "../theme/ThemeSwitcher";
import SyncStatusChip from "./SyncStatusChip";
import UserMenu from "./UserMenu";

export default function AppHeader({ title, user, t, sync, onOpenOffline, onLogout }) {
  return (
    <header className="sticky top-0 z-30 flex-shrink-0 h-[52px] md:h-14 bg-card/95 backdrop-blur border-b no-print">
      <div className="h-full flex items-center gap-3 px-4 md:px-6">
        <h1 className="text-base md:text-[15px] font-semibold tracking-tight truncate min-w-0 flex-1 lg:flex-none lg:w-56">
          {title}
        </h1>

        <div className="lg:flex-1 lg:flex lg:justify-center">
          {user && <CommandPalette />}
        </div>

        <div className="flex items-center gap-1.5 md:gap-2">
          <div className="hidden sm:block">
            <SyncStatusChip {...sync} onClick={onOpenOffline} />
          </div>
          <div className="sm:hidden">
            <SyncStatusChip {...sync} onClick={onOpenOffline} compact />
          </div>
          {user && (
            <>
              <NotificationBell />
              <div className="hidden md:flex items-center gap-1">
                <LanguageSelector />
                <ThemeSwitcher />
              </div>
              <div className="hidden md:block">
                <UserMenu user={user} t={t} onLogout={onLogout} />
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}