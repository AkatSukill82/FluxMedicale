import React, { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { atTime, dateLocale } from '@/i18n/dateLocale';
import { recordAudit } from '@/lib/auditLog';
import { EXTERNAL_SERVICES, setCabinetFeature, useCabinetFeatures } from '@/lib/cabinetFeatures';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

const CONDITIONS = [
  { key: 'contract', label: 'Le cabinet a un contrat de sous-traitance avec le prestataire (RGPD, art. 28).' },
  { key: 'patients', label: 'Les patients sont informés de cet envoi.' },
];

function ConfirmDialog({ service, pending, onConfirm, onClose }) {
  const [checked, setChecked] = useState({});
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Allumer « {service.label} » ?</DialogTitle>
          <DialogDescription>{service.description}</DialogDescription>
        </DialogHeader>
        {service.limit && <p className="rounded-2xl bg-secondary px-4 py-3 text-sm">{service.limit}</p>}
        <div className="space-y-2">
          <p className="text-sm font-semibold">Avant d'allumer, confirmez :</p>
          {CONDITIONS.map(({ key, label }) => (
            <Label key={key} htmlFor={`condition-${key}`} className="flex min-h-11 cursor-pointer items-center gap-3 leading-snug">
              <Checkbox
                id={`condition-${key}`}
                checked={checked[key] === true}
                onCheckedChange={(value) => setChecked({ ...checked, [key]: value === true })}
              />
              {label}
            </Label>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={pending}>Annuler</Button>
          <Button onClick={onConfirm} disabled={pending || !CONDITIONS.every(({ key }) => checked[key])}>
            {pending && <Loader2 className="animate-spin" />}
            Allumer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Services qui font sortir des données du cabinet : tous éteints tant que l'administrateur ne les allume pas. */
export default function ExternalServicesPanel() {
  const queryClient = useQueryClient();
  const { features, config, isLoading } = useCabinetFeatures();
  const [confirming, setConfirming] = useState(null);
  // Sans cette lecture, un interrupteur « éteint » pourrait cacher un service allumé.
  const unreadable = !isLoading && queryClient.getQueryState(['cabinetConfig'])?.status === 'error';

  // Allumé avant que le cabinet ne soit noté : c'est celui de cet administrateur.
  const isGoogleUnclaimed = features.google_calendar_enabled && !config?.google_calendar_cabinet_id;
  useEffect(() => {
    if (isGoogleUnclaimed) setCabinetFeature('google_calendar_enabled', true).catch((error) => console.warn('Cabinet non noté :', error?.message));
  }, [isGoogleUnclaimed]);

  const change = useMutation({
    mutationFn: async ({ key, enabled }) => {
      await setCabinetFeature(key, enabled);
      return recordAudit({
        action: enabled ? 'SERVICE_EXTERNE_ACTIVE' : 'SERVICE_EXTERNE_ETEINT',
        target_entity: 'CabinetConfig',
        target_id: key,
        details: JSON.stringify({
          service: EXTERNAL_SERVICES[key].label,
          ...(enabled && { contrat_confirme: true, patients_informes: true }),
        }),
      });
    },
    onSuccess: (logged, { enabled }) => {
      toast.success(enabled ? 'Service allumé' : 'Service éteint');
      if (!logged) toast.warning("Ce changement n'a pas pu être inscrit au journal");
      setConfirming(null);
    },
    onError: (error) => {
      console.error('Service externe :', error);
      toast.error("Le service n'a pas changé d'état", { description: 'Vérifiez la connexion et réessayez.' });
    },
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Services externes</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Ces services envoient des données hors du dossier. Ils sont éteints tant que vous ne les allumez pas.
        </p>
      </div>

      {unreadable ? (
        <div role="alert" className="space-y-3 rounded-2xl bg-red-50 p-4 text-red-800">
          <p>L'état des services n'a pas pu être lu.</p>
          <Button variant="outline" onClick={() => queryClient.refetchQueries({ queryKey: ['cabinetConfig'] })}>Réessayer</Button>
        </div>
      ) : (
        <ul className="space-y-3">
          {Object.entries(EXTERNAL_SERVICES).map(([key, { label, description, limit }]) => (
            <li key={key} className="flex items-center justify-between gap-4 rounded-2xl border bg-card p-5">
              <div className="min-w-0">
                <Label htmlFor={key} className="cursor-pointer text-base">{label}</Label>
                <p className="mt-1 text-sm text-muted-foreground">{description}</p>
                {key === 'appointment_reminder_enabled' && features[key] && config?.appointment_reminder_blocked_at && (
                  <p role="alert" className="mt-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    {`Base44 n'accepte plus les e-mails aux patients depuis le ${format(new Date(config.appointment_reminder_blocked_at), atTime('d MMMM'), { locale: dateLocale })}. Un nouvel essai a lieu chaque heure, de 9 h à 19 h.`}
                  </p>
                )}
                {limit && <p className="mt-1 text-sm text-muted-foreground">{limit}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-2 py-2">
                <span className="text-sm font-semibold">{features[key] ? 'Allumé' : 'Éteint'}</span>
                <Switch
                  id={key}
                  checked={features[key]}
                  disabled={isLoading || change.isPending}
                  onCheckedChange={(enabled) => (enabled ? setConfirming(key) : change.mutate({ key, enabled: false }))}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="text-sm text-muted-foreground">
        Chaque changement est inscrit au journal. Un service allumé se décrit aussi dans le registre des traitements
        (page Audit, onglet Registres).
      </p>

      {confirming && (
        <ConfirmDialog
          service={EXTERNAL_SERVICES[confirming]}
          pending={change.isPending}
          onConfirm={() => change.mutate({ key: confirming, enabled: true })}
          onClose={() => setConfirming(null)}
        />
      )}
    </div>
  );
}
