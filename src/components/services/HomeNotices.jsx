import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, CircleAlert } from 'lucide-react';
import { createPageUrl } from '@/utils';
import StartNotice from '../profile/StartNotice';
import { SERVICES } from './serviceGuide';
import ServiceNotice from './ServiceNotice';
import { useToFix } from './useToFix';

const ALL = SERVICES.map(({ id }) => id);

/** Sous les boutons de l'accueil : les patients du jour (`children`), puis ce qu'il y a à savoir. */
export default function HomeNotices({ children }) {
  const { items } = useToFix();
  return (
    // Hauteur nulle : ce qui arrive après le chargement ne déplace pas les boutons sous le doigt.
    <div className="h-0">
      <div className="space-y-3 pb-4 pt-4">
        {children}
        <StartNotice />
        {items.length > 0 && (
          <Link
            to={createPageUrl('Services')}
            className="flex min-h-12 items-center gap-3 rounded-2xl border bg-card px-4 py-2.5 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CircleAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 font-medium">{items.length > 1 ? `${items.length} choses à régler` : items[0].title}</span>
            <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
        )}
        <ServiceNotice services={ALL} />
      </div>
    </div>
  );
}
