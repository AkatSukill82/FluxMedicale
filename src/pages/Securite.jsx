import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isValid } from 'date-fns';
import { Ellipsis, KeyRound, Loader2, ShieldCheck, ShieldOff, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import Page from '@/components/Page';
import PageHeader from '@/components/PageHeader';
import KeySetup from '@/components/auth/KeySetup';
import TOTPEnrollment from '@/components/auth/TOTPEnrollment';
import EHealthCertificateManager from '@/components/ehealth/EHealthCertificateManager';
import EIDDiagnostic from '@/components/eid/EIDDiagnostic';
import { formatDate } from '@/components/prescriptions/drugSafety';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { atTime } from '@/i18n/dateLocale';
import { plainError } from '@/lib/plainError';

const LOW = 2;
const callMfa = async (payload) => {
  const { data } = await base44.functions.invoke('mfa', payload);
  if (data?.error) throw new Error(data.error);
  return data;
};
const shown = (value, pattern) => (value && isValid(new Date(value)) ? formatDate(value, pattern) : '');

/** Le téléphone relié, et ce qu'on peut en faire. */
function LinkedPhone({ status, onReplace, onDisable }) {
  const left = status.remaining_backup_codes ?? 0;
  const facts = [
    ['Relié le', shown(status.enrolled_at, 'd MMMM yyyy')],
    ['Dernier code', shown(status.last_used_at, atTime('d MMMM yyyy'))],
    ['Codes de secours restants', String(left)],
  ].filter(([, value]) => value);
  return (
    <section aria-labelledby="actif-titre" className="space-y-5 rounded-3xl border bg-card p-5 sm:p-7">
      <div className="flex items-center gap-4">
        <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-green-100 text-green-800"><ShieldCheck className="h-6 w-6" /></span>
        <div className="min-w-0 flex-1">
          <h2 id="actif-titre" className="text-xl font-semibold">Double authentification activée</h2>
          <p className="text-muted-foreground">Le code de votre téléphone est demandé à chaque connexion, et au plus tard après 12 heures.</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="Autres actions"><Ellipsis /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onReplace}><KeyRound /> Nouveaux codes de secours</DropdownMenuItem>
            <DropdownMenuItem onSelect={onDisable} className="text-red-700"><ShieldOff /> Désactiver</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <dl className="grid gap-2 sm:grid-cols-3">
        {facts.map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-secondary px-4 py-3"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="tabular font-semibold">{value}</dd></div>
        ))}
      </dl>
      {left <= LOW && <p className="rounded-2xl bg-orange-100 px-4 py-2.5 text-orange-900">Il vous reste peu de codes de secours. Demandez-en de nouveaux avec « ⋯ ».</p>}
      <Button variant="outline" size="lg" className="w-full sm:w-auto" onClick={onReplace}><Smartphone /> Changer de téléphone</Button>
    </section>
  );
}

function DisableDialog({ onClose, onDone }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const [isBusy, setIsBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    if (isBusy) return;
    setIsBusy(true);
    setError(null);
    try {
      const { disabled } = await callMfa({ action: 'disable', code: code.trim().toUpperCase() });
      if (disabled !== true) throw new Error("La désactivation n'a pas été confirmée par le serveur");
      toast.success('Double authentification désactivée');
      onDone();
    } catch (failure) {
      setError(plainError(failure));
      setCode('');
      setIsBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !isBusy && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Désactiver la double authentification</DialogTitle>
            <DialogDescription>
              Votre compte ne sera plus protégé que par votre mot de passe. Confirmez avec le code de votre
              application, ou avec un code de secours.
            </DialogDescription>
          </DialogHeader>
          <Input value={code} onChange={(event) => setCode(event.target.value)} placeholder="000000" aria-label="Code d'authentification ou code de secours" autoComplete="one-time-code" className="text-center font-mono text-lg" autoFocus />
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={isBusy}>Annuler</Button>
            <Button type="submit" variant="destructive" disabled={!code.trim() || isBusy}>{isBusy && <Loader2 className="animate-spin" />} Désactiver</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Le code QR s'affiche tout de suite ; une fois le téléphone relié, son état prend sa place. */
export default function SecuritePage() {
  const queryClient = useQueryClient();
  const { data: user } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  // Le secret et les empreintes restent sur le serveur : cet écran ne reçoit que l'état.
  const { data: status, isError, isFetching, refetch } = useQuery({ queryKey: ['mfaStatus'], queryFn: () => callMfa({ action: 'status' }), refetchOnWindowFocus: false });
  const [isReplacing, setIsReplacing] = useState(false);
  // Affichés une seule fois : aucune relecture de l'état ne doit les faire disparaître.
  const [showsCodes, setShowsCodes] = useState(false);
  const [isDisabling, setIsDisabling] = useState(false);
  const refresh = () => {
    setIsReplacing(false);
    setShowsCodes(false);
    setIsDisabling(false);
    queryClient.invalidateQueries({ queryKey: ['currentUser'] });
    return refetch();
  };

  const content = () => {
    if (isError) {
      return (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-3xl bg-red-50 px-5 py-4 text-red-800">
          <p className="flex-1 basis-52">L&apos;état de la double authentification n&apos;a pas pu être lu.</p>
          <Button variant="outline" disabled={isFetching} onClick={() => refetch()}>Réessayer</Button>
        </div>
      );
    }
    if (!status || !user) return <div className="flex justify-center p-10"><Loader2 className="animate-spin" aria-label="Chargement" /></div>;
    if (status.ready === false) return <KeySetup isAdmin={user.role === 'admin'} isLost={status.key_lost === true} onCheck={async () => (await refetch()).data?.ready === true} />;
    if (status.enrolled && !isReplacing && !showsCodes) return <LinkedPhone status={status} onReplace={() => setIsReplacing(true)} onDisable={() => setIsDisabling(true)} />;
    return (
      <div className="space-y-4">
        <TOTPEnrollment user={user} requiresCurrentCode={status.enrolled} onActivated={() => setShowsCodes(true)} onComplete={refresh} />
        {isReplacing && !showsCodes && <div className="text-center"><Button variant="ghost" onClick={() => setIsReplacing(false)}>Annuler le changement</Button></div>}
      </div>
    );
  };

  return (
    <Page className="space-y-6">
      <PageHeader title="Sécurité" />
      <Tabs defaultValue="telephone" className="w-full">
        <TabsList>
          <TabsTrigger value="telephone">Double authentification</TabsTrigger>
          <TabsTrigger value="eid">Carte eID</TabsTrigger>
          <TabsTrigger value="certificats">Certificats eHealth</TabsTrigger>
        </TabsList>
        <TabsContent value="telephone" className="pt-2">{content()}</TabsContent>
        <TabsContent value="eid">
          <Card>
            <CardHeader><CardTitle>Lecture de la carte eID sur ce poste</CardTitle></CardHeader>
            <CardContent><EIDDiagnostic /></CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="certificats"><EHealthCertificateManager /></TabsContent>
      </Tabs>
      {isDisabling && <DisableDialog onClose={() => setIsDisabling(false)} onDone={refresh} />}
    </Page>
  );
}
