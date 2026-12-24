import React from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Ce qui attend une décision ; vide, un mot rassurant. */
export function TaskList({ empty, children }) {
  if (React.Children.toArray(children).length === 0) {
    return <p className="flex items-center gap-2 rounded-2xl bg-green-50 px-4 py-3 text-green-900"><Check className="h-5 w-5 shrink-0" /> {empty}</p>;
  }
  return <ul className="divide-y rounded-2xl border bg-card">{children}</ul>;
}

/** Une chose à faire, dite simplement, avec un seul bouton. */
export function Task({ title, detail, badge, action, onAction, disabled }) {
  return (
    <li className="flex items-center gap-x-4 px-4 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 break-words font-medium">{title} {badge}</p>
        {detail && <p className="break-words text-sm text-muted-foreground">{detail}</p>}
      </div>
      {action && <Button variant="outline" size="sm" disabled={disabled} onClick={onAction}>{action}</Button>}
    </li>
  );
}

/** Écran secondaire d'une page : son titre et le retour. */
export function ToolPage({ title, backLabel, onBack, children }) {
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 pb-6 pt-2 lg:px-8">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" className="-ml-2" aria-label={backLabel} onClick={onBack}><ArrowLeft /></Button>
        <h1 className="text-2xl font-semibold">{title}</h1>
      </div>
      {children}
    </div>
  );
}
