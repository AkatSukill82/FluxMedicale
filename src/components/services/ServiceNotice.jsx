import React from 'react';
import { Link } from 'react-router-dom';
import { CloudAlert } from 'lucide-react';
import { createPageUrl } from '@/utils';
import { SERVICES, isTroubled, troubled, troubleSentence } from './serviceGuide';
import { useServiceStatus } from './useServiceStatus';

/**
 * Prévient qu'un service dont dépend cet écran a un souci. Rien ne s'affiche quand tout va bien
 * ou quand l'état n'est pas lisible.
 *
 * @param {string[]} services  identifiants de serviceGuide.js
 */
export default function ServiceNotice({ services }) {
  const { data } = useServiceStatus();
  const states = Object.fromEntries(SERVICES.filter(({ id }) => services.includes(id) && isTroubled(data?.services?.[id])).map(({ id }) => [id, data.services[id]]));
  const down = troubled(states);
  if (!down.length) return null;
  return (
    <div role="status" className="flex items-start gap-3 rounded-2xl bg-orange-100 px-4 py-3 text-orange-950">
      <CloudAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1">
        <span className="font-medium">{troubleSentence(down, states, data.incidents)}.</span> Cela ne vient pas de vous.{' '}
        <Link to={createPageUrl('Services')} className="whitespace-nowrap underline underline-offset-2">Voir quoi faire</Link>
      </p>
    </div>
  );
}
