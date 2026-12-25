import React from 'react';
import { cn } from '@/lib/utils';

/**
 * Grande touche : une icône dans un rond, un nom, parfois une précision.
 *
 * @param {boolean} [ready]  met la touche en avant (rond encre, bord rose) : c'est elle qui attend quelque chose
 */
const ActionTile = React.forwardRef(({ icon: Icon, label, hint, ready = false, compact = false, className, ...props }, ref) => (
  <button
    ref={ref}
    type="button"
    className={cn(
      'group flex w-full flex-col items-center rounded-3xl border bg-card text-center transition-[border-color,background-color] duration-150 hover:border-blush-deep hover:bg-blush-soft/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-60',
      compact ? 'gap-1.5 px-1 py-2.5' : 'gap-3 px-4 py-6',
      ready && 'border-blush-deep',
      className
    )}
    {...props}
  >
    <span
      className={cn(
        'grid place-items-center rounded-full transition-colors duration-150',
        compact ? 'h-11 w-11' : 'h-[4.5rem] w-[4.5rem]',
        ready ? 'bg-primary text-primary-foreground' : 'bg-secondary group-hover:bg-blush'
      )}
    >
      <Icon className={compact ? 'h-5 w-5' : 'h-6 w-6'} />
    </span>
    <span className={cn('leading-tight', compact ? 'text-sm font-medium lg:text-[0.8125rem] xl:text-sm' : 'text-lg font-medium')}>{label}</span>
    {hint && <span className="-mt-1.5 text-sm text-muted-foreground">{hint}</span>}
  </button>
));
ActionTile.displayName = 'ActionTile';

export default ActionTile;
