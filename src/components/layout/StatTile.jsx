import React from "react";
import { cn } from "@/lib/utils";

const TONES = {
  neutral: "text-muted-foreground",
  primary: "text-primary",
  success: "text-success",
  warning: "text-warning",
  danger: "text-destructive",
};

// Indicateur chiffré sobre : libellé, valeur, icône discrète.
export default function StatTile({ label, value, icon: Icon, tone = "neutral" }) {
  return (
    <div className="bg-card border rounded-xl p-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className="text-2xl md:text-3xl font-semibold tracking-tight tabular mt-1">{value}</p>
      </div>
      {Icon && <Icon className={cn("w-5 h-5 flex-shrink-0", TONES[tone])} />}
    </div>
  );
}