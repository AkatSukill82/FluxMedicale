import React from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MARGINS } from './letterStyle';
import { doctorName } from './macros';

/** Marges, sens de la feuille, en-tête, bas de page et médecin qui envoie. */
export default function PageSettingsDialog({ settings, doctors, doctor, onChange, onClose }) {
  const set = (values) => onChange({ ...settings, ...values });
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Mise en page</DialogTitle>
          <DialogDescription className="sr-only">Marges, sens de la feuille, en-tête et bas de page</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {(doctors.length > 1 || (!doctor && doctors.length > 0)) && (
            <div>
              <Label htmlFor="lettre-medecin">Envoyé par</Label>
              <Select value={doctor?.id || ''} onValueChange={(medecin) => set({ medecin })}>
                <SelectTrigger id="lettre-medecin"><SelectValue placeholder="Choisir le médecin" /></SelectTrigger>
                <SelectContent>{doctors.map((d) => <SelectItem key={d.id} value={d.id}>{doctorName(d)}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="lettre-marges">Marges</Label>
              <Select value={settings.margins || 'normal'} onValueChange={(margins) => set({ margins })}>
                <SelectTrigger id="lettre-marges"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(MARGINS).map(([key, { label }]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="lettre-sens">Feuille</Label>
              <Select value={settings.landscape ? 'paysage' : 'portrait'} onValueChange={(way) => set({ landscape: way === 'paysage' })}>
                <SelectTrigger id="lettre-sens"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="portrait">Debout</SelectItem><SelectItem value="paysage">Couchée</SelectItem></SelectContent>
              </Select>
            </div>
          </div>
          <label className="flex min-h-10 items-center gap-3">
            <Checkbox checked={settings.header !== false} onCheckedChange={(value) => set({ header: value === true })} />
            <span>En-tête du cabinet<span className="block text-sm text-muted-foreground">Logo, nom, adresse et téléphone, repris de Paramètres.</span></span>
          </label>
          <div>
            <Label htmlFor="lettre-pied">Bas de page</Label>
            <Input id="lettre-pied" value={settings.footer || ''} maxLength={120} onChange={(e) => set({ footer: e.target.value })} placeholder="Compte, site du cabinet…" autoComplete="off" />
          </div>
        </div>
        <DialogFooter><Button type="button" onClick={onClose}>Terminer</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
