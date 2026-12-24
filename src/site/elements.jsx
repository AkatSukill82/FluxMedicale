import React from 'react';
import { cn } from '@/lib/utils';
import { appParams } from '@/lib/app-params';

export const Logo = ({ className }) => (
  <svg viewBox="0 0 34 34" className={className} aria-hidden="true">
    <rect width="34" height="34" rx="12" className="fill-primary" />
    <path className="fill-orange-200" d="M13.500 8h7v5.500H26v7h-5.500V26h-7v-5.500H8v-7h5.500z" />
  </svg>
);

/**
 * Entrée de l'application. Un lien ordinaire et non un appel au SDK : le site ne
 * charge aucun code du dossier médical, et la page Dashboard demande elle-même
 * la connexion.
 */
export function SeConnecter({ className }) {
  return (
    <a
      href="/Dashboard"
      className={cn('inline-flex min-h-12 items-center justify-center whitespace-nowrap rounded-full bg-primary px-6 text-base font-bold text-primary-foreground transition-[background-color,transform] duration-150 hover:bg-blue-700 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/50', className)}
    >
      {appParams.token ? 'Ouvrir FluxMed' : 'Se connecter'}
    </a>
  );
}

/**
 * Capture réelle de l'application, dans le cadre de l'appareil. Sur un téléphone,
 * l'écran d'une tablette serait illisible : on montre celui du téléphone.
 */
export function Tablette({ src, telephone, alt, className, priority = false }) {
  return (
    <picture className={cn('block', className)}>
      <source media="(max-width: 639px)" srcSet={telephone} width={390} height={620} />
      <img
        src={src}
        alt={alt}
        width={1180}
        height={820}
        loading={priority ? 'eager' : 'lazy'}
        fetchpriority={priority ? 'high' : undefined}
        decoding="async"
        className="mx-auto block h-auto w-full max-w-[19rem] rounded-[1.75rem] border-[0.5rem] border-blue-900 bg-white sm:max-w-none sm:rounded-[2rem] sm:border-[0.8rem]"
      />
    </picture>
  );
}

/** Largeur commune à toutes les sections. */
export const Cadre = ({ className, children }) => (
  <div className={cn('mx-auto w-full max-w-6xl px-5 sm:px-8', className)}>{children}</div>
);

/** En-tête d'une page intérieure. */
export function TitrePage({ children, intro }) {
  return (
    <Cadre className="pb-10 pt-12 sm:pb-14 sm:pt-20">
      <h1 className="max-w-[18ch] text-[clamp(2.25rem,5vw,3.75rem)] font-black leading-[1.05] tracking-[-0.025em]">{children}</h1>
      {intro && <p className="mt-5 max-w-[62ch] text-lg leading-relaxed text-muted-foreground sm:text-xl">{intro}</p>}
    </Cadre>
  );
}

export const LienTexte = ({ className, ...props }) => (
  <a className={cn('font-bold text-primary underline decoration-2 underline-offset-4 hover:decoration-4', className)} {...props} />
);
