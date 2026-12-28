import React from 'react';
import { cn } from '@/lib/utils';

/** Une teinte par sujet, comme dans le dossier du patient. Le rouge reste aux alertes. */
const TONES = {
  lilas: ['bg-purple-100 text-purple-700', 'bg-blush', 'bg-yellow-200'],
  aqua: ['bg-sky-100 text-sky-700', 'bg-yellow-200', 'bg-purple-200'],
  menthe: ['bg-green-100 text-green-700', 'bg-purple-200', 'bg-yellow-200'],
  creme: ['bg-yellow-100 text-yellow-700', 'bg-sky-200', 'bg-blush'],
  peche: ['bg-orange-100 text-orange-700', 'bg-green-200', 'bg-purple-200'],
  encre: ['bg-blue-100 text-blue-700', 'bg-blush', 'bg-green-200'],
};

/**
 * Rien à montrer : un dessin, une phrase, et de quoi commencer.
 *
 * @param {React.ElementType} icon
 * @param {keyof TONES} [tone]
 * @param {string} title
 * @param {React.ReactNode} [text]  à quoi sert cette page, ou quoi faire
 * @param {boolean} [isCompact]  dans une colonne ou un petit cadre
 * @param {React.ReactNode} [children]  le bouton pour commencer
 */
export default function EmptyState({ icon: Icon, tone = 'lilas', title, text, isCompact = false, className, children }) {
  const [tile, dot, square] = TONES[tone];
  return (
    <div className={cn('flex flex-col items-center justify-center text-center', isCompact ? 'gap-3 px-3 py-6' : 'gap-4 px-5 py-12', className)}>
      <span aria-hidden="true" className={cn('relative grid shrink-0 place-items-center', tile, isCompact ? 'h-14 w-14 rounded-lg' : 'h-20 w-20 rounded-xl')}>
        <span className={cn('absolute -right-2 -top-2 rounded-full ring-4 ring-background', dot, isCompact ? 'h-4 w-4' : 'h-6 w-6')} />
        <span className={cn('absolute -bottom-1.5 -left-2 rotate-12 rounded-[0.3rem] ring-4 ring-background', square, isCompact ? 'h-3 w-3' : 'h-4 w-4')} />
        <Icon className={isCompact ? 'h-6 w-6' : 'h-9 w-9'} strokeWidth={1.75} />
      </span>
      <div className="max-w-md space-y-1">
        <p className={cn('text-balance font-semibold', !isCompact && 'text-lg')}>{title}</p>
        {text && <p className="text-balance text-muted-foreground">{text}</p>}
      </div>
      {children && <div className="flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}
