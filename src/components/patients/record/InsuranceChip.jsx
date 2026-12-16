import React from "react";
import { cn } from "@/lib/utils";

const STYLES = {
  ACTIF: "bg-success-soft text-success",
  EN_ORDRE: "bg-success-soft text-success",
  SUSPENDU: "bg-warning-soft text-warning",
  NON_VERIFIE: "bg-secondary text-muted-foreground",
  EXPIRE: "bg-destructive-soft text-destructive",
  PAS_EN_ORDRE: "bg-destructive-soft text-destructive",
};
const LABELS = {
  ACTIF: "En ordre",
  EN_ORDRE: "En ordre",
  SUSPENDU: "Suspendu",
  NON_VERIFIE: "À vérifier",
  EXPIRE: "Expiré",
  PAS_EN_ORDRE: "Pas en ordre",
};

export default function InsuranceChip({ status, mutuelle, className }) {
  const s = status || "NON_VERIFIE";
  return (
    <span className={cn("inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-xs font-medium whitespace-nowrap", STYLES[s] || STYLES.NON_VERIFIE, className)}>
      {mutuelle && <span className="truncate max-w-[8rem]">{mutuelle} ·</span>}
      {LABELS[s] || s}
    </span>
  );
}