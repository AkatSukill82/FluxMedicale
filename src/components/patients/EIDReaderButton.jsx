import React, { useRef, useState } from 'react';
import { ChevronDown, CreditCard, FileUp, Keyboard, Loader2, Stethoscope } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useEIDReader } from '../eid/useEIDReader';
import DuplicateResolutionDialog from '../eid/DuplicateResolutionDialog';
import ManualNISSLookup from '../eid/ManualNISSLookup';
import EIDDiagnostic from '../eid/EIDDiagnostic';

/** Lecture de carte eID et ses solutions de secours : fichier .eid, NISS, diagnostic. */
export default function EIDReaderButton({ onPatientFound, onPatientCreated, variant = 'default', size = 'default' }) {
  const { isReading, readEID, importEidFile } = useEIDReader();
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

  return (
    <>
      <div className="flex">
        <Button
          onClick={async () => handleResult(await readEID())}
          disabled={isReading}
          variant={variant}
          className={cn('flex-1 rounded-r-none', size === 'lg' && 'h-12 px-5 text-base')}
        >
          {isReading ? <Loader2 className="animate-spin" /> : <CreditCard />}
          {isReading ? 'Confirmez dans Web eID…' : 'Lire la carte eID'}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant={variant} size="icon" className={cn('rounded-l-none', variant === 'outline' ? '-ml-px' : 'ml-px', size === 'lg' && 'h-12 w-11')} aria-label="Autres façons d'identifier un patient">
              <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => fileInput.current.click()}>
              <FileUp /> Importer un fichier .eid
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setShowNiss(true)}>
              <Keyboard /> Saisir le NISS
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setShowSetup(true)}>
              <Stethoscope /> Vérifier le lecteur
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <input ref={fileInput} type="file" accept=".eid,.xml" className="hidden" onChange={handleFile} aria-label="Fichier .eid" />
      </div>

      <Dialog open={showSetup} onOpenChange={setShowSetup}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Lecture de la carte eID sur ce poste</DialogTitle>
            <DialogDescription>Ce qu&apos;il faut pour lire une carte depuis FluxMed.</DialogDescription>
          </DialogHeader>
          <EIDDiagnostic />
        </DialogContent>
      </Dialog>

      <ManualNISSLookup
        isOpen={showNiss}
        onClose={() => setShowNiss(false)}
        onPatientFound={(p) => onPatientFound?.(p)}
        onPatientCreated={(p) => onPatientCreated?.(p)}
      />

      {duplicates && (
        <DuplicateResolutionDialog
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
