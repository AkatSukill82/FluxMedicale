import React from "react";
import { cn } from "@/lib/utils";

// En-tête de page commun : description à gauche, actions à droite.
export default function PageHeader({ title, description, actions, className }) {
  return (
    <div className={cn("flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        {title && <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>}
        {description && <p className="text-sm text-muted-foreground mt-0.5">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}