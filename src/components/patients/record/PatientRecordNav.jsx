import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

function NavList({ groups, active, onSelect }) {
  return (
    <div className="space-y-4">
      {groups.map(g => (
        <div key={g.label}>
          <p className="px-3 mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{g.label}</p>
          {g.items.map(item => {
            const Icon = item.icon;
            const isActive = active === item.key;
            return (
              <button
                key={item.key}
                onClick={() => onSelect(item.key)}
                className={cn(
                  "relative w-full flex items-center gap-2.5 h-9 px-3 rounded-lg text-sm text-left transition-colors",
                  isActive ? "bg-primary-soft text-primary font-medium" : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                )}
              >
                {isActive && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-primary" />}
                <Icon className="w-4 h-4 flex-shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export default function PatientRecordNav({ groups, active, onSelect }) {
  const [open, setOpen] = useState(false);
  const current = groups.flatMap(g => g.items).find(i => i.key === active);
  const CurrentIcon = current?.icon;

  return (
    <>
      <aside className="hidden md:block w-[232px] flex-shrink-0 border-r bg-card overflow-y-auto p-3 no-print">
        <NavList groups={groups} active={active} onSelect={onSelect} />
      </aside>

      <div className="md:hidden sticky top-0 z-10 bg-card border-b px-4 py-2 no-print">
        <button onClick={() => setOpen(true)} className="w-full h-10 px-3 rounded-lg border flex items-center gap-2 text-sm font-medium">
          {CurrentIcon && <CurrentIcon className="w-4 h-4 text-primary" />}
          <span className="flex-1 text-left truncate">{current?.label}</span>
          <ChevronDown className="w-4 h-4 text-muted-foreground" />
        </button>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl max-h-[80vh] overflow-y-auto">
          <SheetHeader className="text-left mb-3"><SheetTitle>Sections du dossier</SheetTitle></SheetHeader>
          <NavList groups={groups} active={active} onSelect={(k) => { onSelect(k); setOpen(false); }} />
        </SheetContent>
      </Sheet>
    </>
  );
}