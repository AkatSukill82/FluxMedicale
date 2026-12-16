import React from "react";
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

export default function MobileTabBar({ items, currentPageName, onMore, moreActive }) {
  const cell = (active) => cn(
    "flex-1 flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
    active ? "text-primary" : "text-muted-foreground"
  );
  return (
    <nav
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-card/95 backdrop-blur border-t no-print"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="h-16 flex">
        {items.map(item => {
          const Icon = item.icon;
          const active = currentPageName === item.path;
          return (
            <Link key={item.path} to={createPageUrl(item.path)} className={cell(active)}>
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-[4.5rem]">{item.short || item.title}</span>
            </Link>
          );
        })}
        <button onClick={onMore} className={cell(moreActive)}>
          <MoreHorizontal className="w-5 h-5" />
          <span>Plus</span>
        </button>
      </div>
    </nav>
  );
}