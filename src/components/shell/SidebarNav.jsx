import React, { useState } from "react";
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { Stethoscope, PanelLeftClose, PanelLeftOpen, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import NavItem from "./NavItem";

export default function SidebarNav({ nav, currentPageName, collapsed, onToggle, isAdmin, user, adminLabel }) {
  const inAdmin = nav.admin.some(i => i.path === currentPageName);
  const [adminOpen, setAdminOpen] = useState(inAdmin);
  const showAdmin = adminOpen || inAdmin;
  const initials = (user?.full_name || "").split(" ").map(s => s[0]).slice(0, 2).join("").toUpperCase();

  return (
    <aside
      className={cn(
        "hidden md:flex flex-col h-screen bg-card border-r flex-shrink-0 no-print transition-[width] duration-200 ease-out",
        collapsed ? "w-16" : "w-[232px]"
      )}
    >
      <div className={cn("h-14 flex items-center border-b px-3", collapsed ? "justify-center" : "justify-between")}>
        {!collapsed && (
          <Link to="/" className="flex items-center gap-2 px-1">
            <span className="w-7 h-7 rounded-lg bg-primary text-primary-foreground flex items-center justify-center">
              <Stethoscope className="w-4 h-4" />
            </span>
            <span className="font-semibold tracking-tight">FluxMed</span>
          </Link>
        )}
        <button
          onClick={onToggle}
          title="Réduire / agrandir ( [ )"
          className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto p-3 space-y-0.5">
        {nav.primary.map(item => (
          <NavItem key={item.path} item={item} collapsed={collapsed} active={currentPageName === item.path} />
        ))}
        <div className="my-3 h-px bg-border" />
        {nav.secondary.map(item => (
          <NavItem key={item.path} item={item} collapsed={collapsed} active={currentPageName === item.path} />
        ))}
      </nav>

      <div className="border-t p-3 space-y-0.5">
        {isAdmin && (
          <>
            {!collapsed && (
              <button
                onClick={() => setAdminOpen(o => !o)}
                className="w-full flex items-center justify-between px-3 h-8 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
              >
                {adminLabel}
                <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", showAdmin && "rotate-180")} />
              </button>
            )}
            {(showAdmin || collapsed) && nav.admin.map(item => (
              <NavItem key={item.path} item={item} collapsed={collapsed} active={currentPageName === item.path} />
            ))}
          </>
        )}
        <Link
          to={createPageUrl(nav.profile.path)}
          title={collapsed ? nav.profile.title : undefined}
          className={cn(
            "mt-1 flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-secondary",
            collapsed && "justify-center",
            currentPageName === nav.profile.path && "bg-primary-soft"
          )}
        >
          <span className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center text-xs font-semibold flex-shrink-0">
            {initials || "?"}
          </span>
          {!collapsed && (
            <span className="min-w-0">
              <span className="block text-sm font-medium truncate">{user?.full_name || nav.profile.title}</span>
              <span className="block text-xs text-muted-foreground truncate">{nav.profile.title}</span>
            </span>
          )}
        </Link>
      </div>
    </aside>
  );
}