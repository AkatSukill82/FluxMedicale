import React from "react";
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { LogOut } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import LanguageSelector from "../i18n/LanguageSelector";
import ThemeSwitcher from "../theme/ThemeSwitcher";
import SyncStatusChip from "./SyncStatusChip";
import { cn } from "@/lib/utils";

function Tile({ item, active, onNavigate }) {
  const Icon = item.icon;
  return (
    <Link
      to={createPageUrl(item.path)}
      onClick={onNavigate}
      className={cn(
        "flex flex-col items-center justify-center gap-2 h-20 rounded-xl border text-xs font-medium text-center px-1 transition-colors",
        active ? "bg-primary-soft text-primary border-transparent" : "bg-card hover:bg-secondary"
      )}
    >
      <Icon className="w-5 h-5" />
      <span className="truncate w-full">{item.title}</span>
    </Link>
  );
}

export default function MobileMoreSheet({ open, onOpenChange, nav, currentPageName, isAdmin, adminLabel, sync, onOpenOffline, onLogout }) {
  const close = () => onOpenChange(false);
  const groups = [{ label: null, items: [...nav.secondary, nav.profile] }];
  if (isAdmin) groups.push({ label: adminLabel, items: nav.admin });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="rounded-t-2xl max-h-[85vh] overflow-y-auto pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <SheetHeader className="text-left">
          <SheetTitle>Menu</SheetTitle>
        </SheetHeader>
        {groups.map((g, i) => (
          <div key={i} className="mt-4">
            {g.label && <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">{g.label}</p>}
            <div className="grid grid-cols-3 gap-2">
              {g.items.map(item => (
                <Tile key={item.path} item={item} active={currentPageName === item.path} onNavigate={close} />
              ))}
            </div>
          </div>
        ))}
        <div className="mt-5 flex items-center justify-between gap-2 border-t pt-4">
          <SyncStatusChip {...sync} onClick={() => { close(); onOpenOffline(); }} />
          <div className="flex items-center gap-1">
            <LanguageSelector />
            <ThemeSwitcher />
          </div>
        </div>
        <button
          onClick={() => { close(); onLogout(); }}
          className="mt-3 w-full h-11 rounded-lg flex items-center justify-center gap-2 text-sm font-medium text-destructive bg-destructive-soft"
        >
          <LogOut className="w-4 h-4" />
          Se déconnecter
        </button>
      </SheetContent>
    </Sheet>
  );
}