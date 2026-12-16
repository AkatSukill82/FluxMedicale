import React from "react";
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { cn } from "@/lib/utils";

export default function NavItem({ item, active, collapsed }) {
  const Icon = item.icon;
  return (
    <Link
      to={createPageUrl(item.path)}
      title={collapsed ? item.title : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex items-center gap-3 h-10 rounded-lg px-3 text-sm transition-colors duration-150",
        collapsed && "justify-center px-0",
        active
          ? "bg-primary-soft text-primary font-medium"
          : "text-muted-foreground hover:bg-secondary hover:text-foreground"
      )}
    >
      {active && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-primary" />}
      <Icon className="w-[18px] h-[18px] flex-shrink-0" />
      {!collapsed && <span className="truncate">{item.title}</span>}
    </Link>
  );
}