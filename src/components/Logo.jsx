import React from 'react';

export default function Logo({ className }) {
  return (
    <svg viewBox="0 0 34 34" className={className} aria-hidden="true">
      <circle cx="17" cy="17" r="17" className="fill-primary" />
      <path className="fill-blush" d="M13.750 7.500h6.500v6.250h6.250v6.500h-6.250v6.250h-6.500v-6.250H7.500v-6.500h6.250z" />
    </svg>
  );
}
