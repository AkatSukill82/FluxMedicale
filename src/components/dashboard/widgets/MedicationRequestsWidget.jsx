import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Pill } from 'lucide-react';
import { cn } from '@/lib/utils';
import { createPageUrl } from '@/utils';
import { REQUEST_KINDS, useMedicationRequests } from '../../prescriptions/useMedicationRequests';
import WidgetCard from '../WidgetCard';

/** Les trois sortes de demandes de médicaments, chacune avec sa couleur et son nombre. */
export default function MedicationRequestsWidget() {
  const { counts, details, total, isLoading, isError, refetch } = useMedicationRequests();

  return (
    <WidgetCard
      title="Demandes de médicaments"
      icon={Pill}
      tone="mauve"
      aside={total > 0 ? `${total} à traiter` : 'Tout est traité'}
      isLoading={isLoading}
      isError={isError}
      onRetry={refetch}
    >
      <ul className="space-y-2">
        {REQUEST_KINDS.map(({ key, label, icon: Icon, tile }) => (
          <li key={key}>
            <Link
              to={createPageUrl(`Prescriptions?vue=${key}`)}
              className="flex items-center gap-4 rounded-xl bg-white p-3 pr-4 transition-colors hover:bg-purple-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className={cn('grid h-12 w-12 shrink-0 place-items-center rounded-lg', tile)}><Icon className="h-6 w-6" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-bold">{label}</span>
                <span className="block text-sm text-muted-foreground">{details[key]}</span>
              </span>
              <span className={cn('tabular text-2xl font-extrabold', counts[key] === 0 && 'text-muted-foreground')}>{counts[key]}</span>
              <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </WidgetCard>
  );
}
