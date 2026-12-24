import React from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { ShieldCheck } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { CONSENTS, hasConsent, setConsent } from './patientConsents';
import PatientRightsPanel from './PatientRightsPanel';
import PatientAccessHistory from './PatientAccessHistory';
import { atTime } from '@/i18n/dateLocale';

const formatDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !isNaN(date.getTime()) ? format(date, atTime('dd/MM/yyyy')) : 'date inconnue';
};

/** Accords du patient : chacun se donne et se retire du même geste. */
export function ConsentCard({ patient, onUpdate }) {
  const { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  // Même règle que le serveur : l'administrateur, ou la personne qui a créé la fiche.
  const canEdit = Boolean(user) && (user.role === 'admin'
    || patient.created_by_id === user.id || patient.created_by === user.email);

  const save = useMutation({
    mutationFn: ({ key, granted }) => setConsent({ patient, key, granted }),
    onSuccess: (logged, { granted }) => {
      toast.success(granted ? 'Accord enregistré' : 'Accord retiré');
      if (!logged) toast.warning("Ce choix n'a pas pu être inscrit au journal");
      onUpdate?.();
    },
    onError: (error) => {
      console.error('Consentement :', error);
      toast.error("Le choix du patient n'a pas été enregistré");
    },
  });

  const consent = patient.gdpr_consent;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <ShieldCheck className="h-6 w-6 text-blue-600" />
          Consentements
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="rounded-2xl bg-blue-50 p-4 text-sm text-blue-900">
          Soigner le patient et tenir son dossier ne demandent pas d'accord (RGPD, art. 9.2.h).
          Les usages ci-dessous, oui. Refuser l'un d'eux ne change rien aux soins.
        </p>

        <ul className="divide-y">
          {CONSENTS.map(({ key, label, description }) => {
            const id = `${key}-${patient.id}`;
            const granted = save.isPending && save.variables.key === key
              ? save.variables.granted
              : hasConsent(patient, key);
            return (
              <li key={key} className="flex items-center justify-between gap-4 py-4">
                <div className="min-w-0">
                  <Label htmlFor={id} className="cursor-pointer text-base">{label}</Label>
                  <p className="text-sm text-muted-foreground">{description}</p>
                  {consent?.consent_dates?.[key] && (
                    <p className="text-sm font-semibold">{granted ? 'Donné' : 'Retiré'} le {formatDate(consent.consent_dates[key])}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2 py-2">
                  <span className="text-sm font-semibold">{granted ? 'Oui' : 'Non'}</span>
                  <Switch
                    id={id}
                    checked={granted}
                    disabled={!canEdit || save.isPending}
                    onCheckedChange={(checked) => save.mutate({ key, granted: checked })}
                  />
                </div>
              </li>
            );
          })}
        </ul>

        {(consent?.consent_date || consent?.revoked_date) && (
          <p className="text-sm text-muted-foreground">
            {consent.consent_date && `Dernier choix enregistré le ${formatDate(consent.consent_date)}${consent.recorded_by ? ` par ${consent.recorded_by}` : ''}. `}
            {consent.revoked_date && `Dernier retrait le ${formatDate(consent.revoked_date)}.`}
          </p>
        )}
        {user && !canEdit && (
          <p className="text-sm text-muted-foreground">
            Seuls l'administrateur et la personne qui a créé la fiche peuvent changer ces choix.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/** Consentements, droits du patient et historique des accès, dans la fiche administrative. */
export default function GDPRConsentManager({ patient, onUpdate }) {
  return (
    <>
      <ConsentCard patient={patient} onUpdate={onUpdate} />
      <PatientRightsPanel patient={patient} />
      <PatientAccessHistory key={patient.id} patientId={patient.id} />
    </>
  );
}
