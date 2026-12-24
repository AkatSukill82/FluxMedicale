import React from 'react';
import { Sparkles } from 'lucide-react';
import { EXTERNAL_SERVICES, useCabinetFeatures } from '@/lib/cabinetFeatures';
import { LOCALE } from '@/i18n/language';
import { tr } from '@/i18n/translate';

/**
 * Affiche un écran d'IA seulement si le cabinet a activé le service, sinon dit
 * pourquoi il est éteint et où l'activer.
 */
export function AiGate({ feature = 'ai_text_enabled', children }) {
  const { features, isLoading } = useCabinetFeatures();
  if (features[feature]) return children;
  if (isLoading) return null;
  return (
    <div className="rounded-2xl bg-sidebar p-4 text-sm text-muted-foreground flex gap-3">
      <Sparkles className="w-6 h-6 shrink-0 text-primary" aria-hidden="true" />
      <div className="space-y-1">
        <p className="font-semibold text-foreground">{EXTERNAL_SERVICES[feature].label} : service éteint</p>
        <p>{EXTERNAL_SERVICES[feature].description}</p>
        <p>L&apos;administrateur du cabinet peut l&apos;activer dans Utilisateurs, onglet Services externes.</p>
      </div>
    </div>
  );
}

/** À placer au-dessus de tout texte produit par l'IA (règlement européen 2024/1689, art. 50). */
export function AiContentNotice({ children }) {
  return (
    <p className="flex items-start gap-2 rounded-2xl bg-yellow-50 p-3 text-sm text-yellow-900">
      <Sparkles className="w-5 h-5 shrink-0" aria-hidden="true" />
      <span>{children || "Texte produit par une IA, à relire. Il peut être faux ou incomplet et n'est pas un avis médical."}</span>
    </p>
  );
}

/** Mention gardée dans le dossier quand un texte d'IA y est repris. */
export const aiMention = (date = new Date()) =>
  tr(`[Proposé par une IA le ${date.toLocaleDateString(LOCALE)}, relu par le médecin]`);
