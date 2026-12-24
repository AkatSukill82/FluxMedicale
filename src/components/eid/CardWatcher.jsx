import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { createPageUrl } from '@/utils';
import { lazyPage, OnDemand } from '@/lib/lazyPage';
import { plainError } from '@/lib/plainError';
import { getPatientDisplayName } from '../agenda/agendaUtils';
import { setAutoReadStatus, useAutoReadStatus, waitForCard } from './eidHelper';
import { createPatientFromCard, openPatientFromCard } from './openPatientFromCard';

const DuplicateResolutionDialog = lazyPage(() => import('./DuplicateResolutionDialog'));

const RETRY_MS = 10000;
const SOURCE = "dès l'insertion";

/** Une fenêtre est ouverte (consultation, formulaire…) : changer d'écran ferait perdre le fil. */
const isBusy = () => !!document.querySelector('[role="dialog"], [role="alertdialog"]');

const pause = (ms, signal) => new Promise((resolve) => {
  const timer = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
});

/** Ouvre le dossier du patient dès que sa carte entre dans le lecteur, sur toutes les pages. */
export default function CardWatcher() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const isEnabled = useAutoReadStatus() !== 'off';
  const [unknownCard, setUnknownCard] = useState(null);
  const [duplicates, setDuplicates] = useState(null);
  const [isCreating, setIsCreating] = useState(false);

  const open = useCallback((patient) => {
    queryClient.invalidateQueries({ predicate: ({ queryKey }) => /patient/i.test(String(queryKey?.[0])) });
    navigate(createPageUrl(`Patients?patient=${patient.id}`));
  }, [navigate, queryClient]);

  // Toujours la dernière version : la boucle d'attente dure plus longtemps qu'un affichage.
  const handleCard = useRef(null);
  useEffect(() => {
    handleCard.current = async (card) => {
      const result = await openPatientFromCard(card, SOURCE, { create: false });
      if (result.status === 'DUPLICATES') setDuplicates(result);
      else if (result.status === 'NOT_FOUND') setUnknownCard(card);
      else {
        const { patient } = result;
        const name = getPatientDisplayName(patient);
        if (new URLSearchParams(location.search).get('patient') === patient.id) {
          toast.success('La carte correspond à ce dossier', { description: name });
        } else if (isBusy()) {
          toast.info(`Carte lue : ${name}`, {
            description: "Terminez ce que vous faites, ou ouvrez son dossier maintenant.",
            duration: 20000,
            action: { label: 'Ouvrir', onClick: () => open(patient) },
          });
        } else {
          open(patient);
          toast.success(`Dossier de ${name}`, result.addressAdded && { description: 'Adresse reprise de la carte' });
        }
      }
    };
  });

  useEffect(() => {
    if (!isEnabled) return undefined;
    const stop = new AbortController();
    let wait = null; // attente en cours : lâchée quand la page passe derrière, pour qu'une autre fenêtre reçoive la carte

    const watch = async () => {
      while (!stop.signal.aborted) {
        if (document.visibilityState !== 'visible') {
          await new Promise((resolve) => {
            document.addEventListener('visibilitychange', resolve, { once: true });
            stop.signal.addEventListener('abort', resolve, { once: true });
          });
          continue;
        }
        wait = new AbortController();
        const { signal } = wait;
        try {
          const card = await waitForCard(signal);
          if (stop.signal.aborted) return;
          if (card) {
            setAutoReadStatus('reading');
            await handleCard.current(card);
          }
          setAutoReadStatus('waiting');
        } catch (error) {
          if (stop.signal.aborted) return;
          if (signal.aborted) continue;
          if (error.code === 'ABSENT' || error.code === 'REFUSE') {
            setAutoReadStatus(error.code === 'ABSENT' ? 'absent' : 'refused');
            await pause(RETRY_MS, signal);
          } else {
            setAutoReadStatus('waiting');
            if (error.code !== 'SANS_CARTE') toast.error(plainError(error), { duration: 7000 });
          }
        }
      }
    };
    const onHide = () => { if (document.visibilityState !== 'visible') wait?.abort(); };
    const onStop = () => wait?.abort();
    document.addEventListener('visibilitychange', onHide);
    stop.signal.addEventListener('abort', onStop, { once: true });
    watch();
    return () => {
      stop.abort();
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [isEnabled]);

  const create = async () => {
    setIsCreating(true);
    try {
      open(await createPatientFromCard(unknownCard));
      toast.success('Dossier créé', { description: `${unknownCard.firstName} ${unknownCard.lastName}` });
      setUnknownCard(null);
    } catch (error) {
      toast.error("Le dossier n'a pas été créé", { description: plainError(error), duration: 7000 });
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <>
      <Dialog open={!!unknownCard} onOpenChange={(next) => !next && !isCreating && setUnknownCard(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Nouveau patient ?</DialogTitle>
            <DialogDescription>Cette carte n&apos;a pas encore de dossier.</DialogDescription>
          </DialogHeader>
          {unknownCard && (
            <div className="rounded-xl bg-secondary p-4">
              <p className="text-lg font-semibold">{unknownCard.firstName} {unknownCard.lastName}</p>
              {unknownCard.birthDate && (
                <p className="tabular text-sm text-muted-foreground">Né(e) le {unknownCard.birthDate.split('-').reverse().join('/')}</p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setUnknownCard(null)} disabled={isCreating}>Non</Button>
            <Button onClick={create} disabled={isCreating}>
              {isCreating ? <Loader2 className="animate-spin" /> : <UserPlus />} Créer le dossier
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {duplicates && (
        <OnDemand
          panel={DuplicateResolutionDialog}
          isOpen
          onCancel={() => setDuplicates(null)}
          duplicates={duplicates.patients}
          eidData={duplicates.eidData}
          niss={duplicates.niss}
          onSelectPatient={(patient) => { setDuplicates(null); open(patient); }}
        />
      )}
    </>
  );
}
