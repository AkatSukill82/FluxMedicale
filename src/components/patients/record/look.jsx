import React from 'react';
import { Activity, Baby, Bandage, FileCheck, FileText, FlaskConical, HeartPulse, Info, NotebookPen, Pill, ReceiptText, Route, Stethoscope, Syringe } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Une couleur et un dessin par sujet, les mêmes dans la liste, à droite et dans le résumé.
 * Le rouge reste aux alertes : aucun sujet ne le porte.
 */
export const LOOKS = {
  consultation: { icon: Stethoscope, ink: 'text-purple-700', tile: 'bg-purple-100 text-purple-700', desk: 'bg-purple-50' },
  labo: { icon: FlaskConical, ink: 'text-sky-700', tile: 'bg-sky-100 text-sky-700', desk: 'bg-sky-50' },
  ordonnance: { icon: Pill, ink: 'text-green-700', tile: 'bg-green-100 text-green-700', desk: 'bg-green-50' },
  document: { icon: FileText, ink: 'text-yellow-700', tile: 'bg-yellow-100 text-yellow-700', desk: 'bg-yellow-50' },
  soin: { icon: Bandage, ink: 'text-orange-700', tile: 'bg-orange-100 text-orange-700', desk: 'bg-orange-50' },
  facture: { icon: ReceiptText, ink: 'text-blue-700', tile: 'bg-blue-100 text-blue-700', desk: 'bg-blue-50' },
  mesure: { icon: Activity, ink: 'text-sky-700', tile: 'bg-sky-100 text-sky-700', desk: 'bg-sky-50' },
  antecedent: { icon: HeartPulse, tile: 'bg-purple-100 text-purple-700' },
  note: { icon: NotebookPen, tile: 'bg-yellow-100 text-yellow-700' },
  profil: { icon: Info, tile: 'bg-blue-100 text-blue-700' },
  chapitre: { icon: FileCheck, tile: 'bg-green-100 text-green-700' },
  vaccin: { icon: Syringe, tile: 'bg-blue-100 text-blue-700' },
  grossesse: { icon: Baby, tile: 'bg-purple-100 text-purple-700' },
  trajet: { icon: Route, tile: 'bg-sky-100 text-sky-700' },
};

export function LookIcon({ look, className }) {
  const { icon: Icon, tile } = LOOKS[look];
  return <span aria-hidden="true" className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-md', tile, className)}><Icon className="h-4 w-4" /></span>;
}
