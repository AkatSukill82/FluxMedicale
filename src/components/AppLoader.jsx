import React from 'react';
import Logo from './Logo';

/** Attente avant l'ouverture de l'application, sur le même fond qu'elle. */
export default function AppLoader({ label = 'Ouverture de FluxMed' }) {
  return (
    <div role="status" className="fond-app fixed inset-0 grid place-items-center">
      <Logo className="h-16 w-16 animate-pulse" />
      <span className="sr-only">{label}</span>
    </div>
  );
}
