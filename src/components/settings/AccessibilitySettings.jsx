import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useTheme } from '../theme/ThemeProvider';
import DisplayModeControl from './DisplayModeControl';
import TextSizeControl from './TextSizeControl';

const OPTIONS = [
  ['highContrast', 'Contraste élevé', 'Des couleurs plus marquées entre le texte et le fond'],
  ['reducedMotion', 'Moins d\'animations', 'Les fenêtres apparaissent sans mouvement'],
];

/** Réglages d'affichage de cet appareil ; ils s'appliquent tout de suite. */
export default function AccessibilitySettings() {
  const { accessibility, setAccessibility } = useTheme();

  return (
    <Card>
      <CardHeader><CardTitle>Affichage</CardTitle></CardHeader>
      <CardContent className="space-y-5">
        <p className="text-muted-foreground">
          Les lettres, les icônes et les boutons grandissent ou rapetissent ensemble, sur cet appareil seulement.
        </p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <TextSizeControl className="w-60" />
          <div className="min-w-0 flex-1 basis-64 rounded-2xl border px-4 py-3">
            <p className="font-semibold">Exemple de patient, 54 ans</p>
            <p className="text-sm text-muted-foreground">Paracétamol 1 g, un comprimé trois fois par jour pendant 5 jours</p>
          </div>
        </div>
        <ul className="divide-y border-t">
          <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
            <div className="min-w-0 flex-1 basis-64">
              <p className="font-medium">Clair ou sombre</p>
              <p className="text-sm text-muted-foreground">Le mode sombre repose les yeux la nuit. « Auto » suit le réglage de l&apos;appareil. Les documents imprimés restent sur fond blanc.</p>
            </div>
            <DisplayModeControl className="w-72 max-w-full" />
          </li>
          {OPTIONS.map(([key, label, detail]) => (
            <li key={key} className="flex items-center justify-between gap-4 py-3 last:pb-0">
              <div>
                <Label htmlFor={key} className="text-base font-medium">{label}</Label>
                <p className="text-sm text-muted-foreground">{detail}</p>
              </div>
              <Switch id={key} checked={accessibility[key]} onCheckedChange={(checked) => setAccessibility({ ...accessibility, [key]: checked })} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
