import React from "react";
import { cn } from "@/lib/utils";

// Statut de connexion et de synchronisation ; ouvre le panneau hors-ligne.
export default function SyncStatusChip({ isOnline, isSyncing, pendingCount, onClick, compact }) {
  const state = !isOnline ? "offline" : isSyncing || pendingCount > 0 ? "syncing" : "ok";
  const label = {
    ok: "En ligne · Synchronisé",
    syncing: pendingCount > 0 ? `${pendingCount} en attente` : "Synchronisation…",
    offline: "Hors ligne",
  }[state];
  const dot = { ok: "bg-success", syncing: "bg-warning animate-pulse", offline: "bg-muted-foreground" }[state];

  return (
    <button
      onClick={onClick}
      title={label}
      className={cn(
        "flex items-center gap-2 h-8 rounded-full text-xs font-medium transition-colors hover:bg-secondary",
        compact ? "w-8 justify-center" : "px-3 border",
        state === "offline" && !compact && "bg-warning-soft text-warning border-transparent"
      )}
    >
      <span className={cn("w-2 h-2 rounded-full", dot)} />
      {!compact && <span className="whitespace-nowrap">{label}</span>}
    </button>
  );
}