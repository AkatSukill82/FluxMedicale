import React, { useRef, useState } from 'react';
import { ChevronDown, CreditCard, Ellipsis, FileUp, Keyboard, Loader2, ScanLine } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { lazyPage, OnDemand } from '@/lib/lazyPage';
import { useEIDReader } from '../eid/useEIDReader';
import ManualNISSLookup from '../eid/ManualNISSLookup';
import EIDDiagnostic from '../eid/EIDDiagnostic';
import AutoReadSetup from '../eid/AutoReadSetup';
import { useAutoReadStatus } from '../eid/eidHelper';
import ActionTile from '../ActionTile';

const DuplicateResolutionDialog = lazyPage(() => import('../eid/DuplicateResolutionDialog'));

/**
 * Lecture de carte eID et ses solutions de secours : fichier .eid, NISS, réglage du poste.
 *
 * @param {boolean} [tile]  grande touche de l'accueil, qui montre aussi que le lecteur attend une carte
 */
export default function EIDReaderButton({ onPatientFound, onPatientCreated, tile = false, variant = 'default', size = 'default' }) {
  const { isReading, readEID, importEidFile } = useEIDReader();
  const autoRead = useAutoReadStatus();
  const isBusy = isReading || autoRead === 'reading';
  const [duplicates, setDuplicates] = useState(null);
  const [showNiss, setShowNiss] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const fileInput = useRef(null);

  const handleResult = (result) => {
    if (result.status === 'MATCH') onPatientFound?.(result.patient);
    else if (result.status === 'CREATED') onPatientCreated?.(result.patient);
    else if (result.status === 'DUPLICATES') setDuplicates(result);
    else if (result.status === 'SETUP') setShowSetup(true);
  };

  const handleFile = async (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    if (file) handleResult(await importEidFile(file));
  };

  const read = async () => handleResult(await readEID());
  const otherWays = (
    <DropdownMenuContent align="end">
      <DropdownMenuItem onSelect={() => setShowNiss(true)}>
        <Keyboard /> Saisir le NISS
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => fileInput.current.click()}>
        <FileUp /> Importer un fichier .eid
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => setShowSetup(true)}>
        <ScanLine /> Lecture automatique
      </DropdownMenuItem>
    </DropdownMenuContent>
  );

  return (
    <>
      {tile ? (
        <div className="relative">
          <ActionTile
            icon={isBusy ? Loader2 : CreditCard}
            label="Lire la carte eID"
            hint={isBusy ? 'Lecture en cours…' : {
              waiting: 'Insérez la carte, le dossier s\'ouvre',
              absent: 'Programme de lecture fermé',
              refused: 'Lecture à autoriser sur ce poste',
            }[autoRead] || 'Ouvre ou crée le dossier'}
            ready={autoRead === 'waiting' || autoRead === 'reading'}
            onClick={autoRead === 'absent' || autoRead === 'refused' ? () => setShowSetup(true) : read}
            disabled={isBusy}
            className={cn('h-full', isBusy && '[&_svg]:animate-spin')}
          />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="absolute right-2 top-2 text-muted-foreground" aria-label="Autres façons d'identifier un patient">
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            {otherWays}
          </DropdownMenu>
        </div>
      ) : (
      <div className="flex">
        <Button
          onClick={read}
          disabled={isBusy}
          variant={variant}
          className={cn('flex-1 rounded-r-none max-sm:px-3.5', size === 'lg' && 'h-12 px-5 text-base')}
        >
          {isBusy ? <Loader2 className="animate-spin" /> : <CreditCard className="max-sm:hidden" />}
          {isBusy ? (autoRead === 'off' ? 'Confirmez dans Web eID…' : 'Lecture…') : 'Lire la carte eID'}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant={variant} size="icon" className={cn('rounded-l-none', variant === 'outline' ? '-ml-px' : 'ml-px', size === 'lg' && 'h-12 w-11')} aria-label="Autres façons d'identifier un patient">
              <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
          {otherWays}
        </DropdownMenu>
      </div>
      )}
      <input ref={fileInput} type="file" accept=".eid,.xml" className="hidden" onChange={handleFile} aria-label="Fichier .eid" />

      <Dialog open={showSetup} onOpenChange={setShowSetup}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Lecture de la carte eID sur ce poste</DialogTitle>
            <DialogDescription>Le dossier s&apos;ouvre dès que la carte entre dans le lecteur.</DialogDescription>
          </DialogHeader>
          <AutoReadSetup />
          <details className="border-t pt-3 text-sm">
            <summary className="cursor-pointer font-medium">Sans ce programme, avec Web eID</summary>
            <EIDDiagnostic />
          </details>
        </DialogContent>
      </Dialog>

      <ManualNISSLookup
        isOpen={showNiss}
        onClose={() => setShowNiss(false)}
        onPatientFound={(p) => onPatientFound?.(p)}
        onPatientCreated={(p) => onPatientCreated?.(p)}
      />

      {duplicates && (
        <OnDemand
          panel={DuplicateResolutionDialog}
          isOpen
          onCancel={() => setDuplicates(null)}
          duplicates={duplicates.patients}
          eidData={duplicates.eidData}
          niss={duplicates.niss}
          onSelectPatient={(patient) => { setDuplicates(null); onPatientFound?.(patient); }}
        />
      )}
    </>
  );
}
