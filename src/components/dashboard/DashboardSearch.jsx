import React from "react";
import { Search, ChevronRight } from "lucide-react";

export default function DashboardSearch({ value, onChange, onSubmit, results, onPick, placeholder }) {
  return (
    <div className="relative">
      <form onSubmit={onSubmit}>
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full h-14 pl-12 pr-4 rounded-xl border bg-card text-[15px] placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background transition-shadow"
        />
      </form>
      {results.length > 0 && value.length >= 2 && (
        <div className="absolute z-20 w-full mt-2 bg-popover border rounded-xl shadow-lg overflow-hidden">
          <div className="max-h-80 overflow-y-auto divide-y">
            {results.slice(0, 6).map(p => {
              const name = p.name?.find(n => n.use === 'official');
              const fullName = `${(name?.given || []).join(' ')} ${name?.family || ''}`.trim();
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onPick(p)}
                  className="w-full px-4 h-14 text-left hover:bg-secondary flex items-center gap-3 transition-colors"
                >
                  <span className="w-8 h-8 bg-secondary rounded-full flex items-center justify-center text-xs font-semibold">
                    {name?.given?.[0]?.[0]}{name?.family?.[0]}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium truncate">{fullName}</span>
                    <span className="block text-xs text-muted-foreground font-mono">{p.birthDate}</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-muted-foreground" />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}