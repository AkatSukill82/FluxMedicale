import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Loader2, Search, UserPlus, ArrowRight } from 'lucide-react';
import { nissValidator } from './nissValidator';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { recordAudit } from '@/lib/auditLog';
import { findPatientsByNiss } from '@/lib/patientLookup';
import { plainError } from '@/lib/plainError';
import { createPatient } from '../secretariat/secretariat';

const SSIN_SYSTEM = 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin';

function parseNISS(niss) {
  if (!niss || niss.length !== 11) return {};
  // Le siècle se déduit de la clé de contrôle, pas de l'année courante
  const date = nissValidator.extractBirthDate(niss);
  return {
    birthDate: date ? format(date, 'yyyy-MM-dd') : '',
    gender: nissValidator.extractGender(niss)
  };
}

export default function ManualNISSLookup({ isOpen, onClose, onPatientFound, onPatientCreated }) {
  const [niss, setNiss] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResult, setSearchResult] = useState(null); // null | 'not_found' | patient object
  const [nissError, setNissError] = useState('');

  const reset = () => {
    setNiss('');
    setFirstName('');
    setLastName('');
    setBirthDate('');
    setIsSearching(false);
    setSearchResult(null);
    setNissError('');
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleSearch = async () => {
    const normalized = nissValidator.normalize(niss);
    const validation = nissValidator.validate(normalized);
    
    if (!validation.isValid) {
      setNissError(validation.error);
      return;
    }
    setNissError('');
    setIsSearching(true);

    try {
      // Recherche serveur sur toute la patientèle (Patient.list est paginé)
      const { matches, truncated } = await findPatientsByNiss(normalized);
      if (matches.length > 0) {
        setSearchResult(matches[0]);
        if (matches.length > 1) {
          toast.warning(`${matches.length} dossiers portent ce NISS : vérifiez qu'il s'agit du bon.`);
        }
      } else if (truncated) {
        // Balayage incomplet : ne pas proposer la création, risque de doublon
        setNissError('Recherche incomplète : cherchez le patient par son nom avant de créer un dossier.');
      } else {
        setSearchResult('not_found');
        setBirthDate(parseNISS(normalized).birthDate || '');
      }
    } catch (error) {
      setNissError(plainError(error));
    } finally {
      setIsSearching(false);
    }
  };

  const handleOpenPatient = () => {
    if (searchResult && searchResult !== 'not_found') {
      onPatientFound(searchResult);
      handleClose();
    }
  };

  const handleCreatePatient = async () => {
    const normalized = nissValidator.normalize(niss);
    if (!firstName.trim() || !lastName.trim()) {
      toast.error('Veuillez saisir le nom et le prénom du patient.');
      return;
    }
    if (!birthDate || birthDate > format(new Date(), 'yyyy-MM-dd')) {
      toast.error('Veuillez saisir une date de naissance valide.');
      return;
    }

    setIsSearching(true);
    const parsed = parseNISS(normalized);
    
    let newPatient;
    try {
      ({ patient: newPatient } = await createPatient({
        identifier: [{ system: SSIN_SYSTEM, value: normalized }],
        name: [{ use: 'official', family: lastName.trim(), given: [firstName.trim()] }],
        gender: parsed.gender || 'unknown',
        birthDate,
        statut: 'Actif'
      }));
    } catch (error) {
      toast.error("Le dossier n'a pas été créé", { description: plainError(error) });
      setIsSearching(false);
      return;
    }

    const currentUser = await base44.auth.me().catch(() => null);
    await recordAudit({
      user_email: currentUser?.email,
      action: 'MANUAL_PATIENT_CREATED',
      target_entity: 'Patient',
      target_id: newPatient.id,
      details: 'Dossier créé par saisie du numéro national',
      timestamp: new Date().toISOString()
    }).catch(console.error);

    toast.success(`Patient ${firstName} ${lastName} créé avec succès`);
    setIsSearching(false);
    onPatientCreated(newPatient);
    handleClose();
  };

  const normalizedNiss = nissValidator.normalize(niss);
  const parsed = normalizedNiss.length === 11 ? parseNISS(normalizedNiss) : null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Recherche patient par NISS</DialogTitle>
          <DialogDescription>
            Saisissez le numéro national du patient pour ouvrir ou créer son dossier.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          {/* NISS Input */}
          <div>
            <Label htmlFor="niss">Numéro national (NISS)</Label>
            <div className="flex gap-2 mt-1">
              <Input
                id="niss"
                placeholder="Ex: 85.07.15-123.45"
                value={niss}
                onChange={(e) => {
                  setNiss(e.target.value);
                  setSearchResult(null);
                  setNissError('');
                }}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                className="font-mono"
                autoFocus
              />
              <Button onClick={handleSearch} disabled={isSearching || !niss.trim()} aria-label="Rechercher">
                {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              </Button>
            </div>
            {nissError && <p className="text-sm text-red-600 mt-1">{nissError}</p>}
            {parsed && !nissError && normalizedNiss.length === 11 && (
              <p className="text-xs text-muted-foreground mt-1">
                {parsed.birthDate ? `Né(e) le ${parsed.birthDate}` : 'Date de naissance non déductible du NISS'}
                {parsed.gender !== 'unknown' && ` • ${parsed.gender === 'male' ? 'Masculin' : 'Féminin'}`}
              </p>
            )}
          </div>

          {/* Result: Patient found */}
          {searchResult && searchResult !== 'not_found' && (
            <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
              <p className="text-sm font-semibold text-green-800 mb-1">Patient trouvé</p>
              <p translate="no" className="text-green-700">
                {(searchResult.name?.[0]?.given || []).join(' ')} {searchResult.name?.[0]?.family}
              </p>
              {searchResult.birthDate && (
                <p className="text-xs text-green-600 mt-0.5">Né(e) le {searchResult.birthDate}</p>
              )}
              <Button onClick={handleOpenPatient} className="w-full mt-3 gap-2">
                <ArrowRight className="w-4 h-4" />
                Ouvrir le dossier
              </Button>
            </div>
          )}

          {/* Result: Not found - create */}
          {searchResult === 'not_found' && (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg space-y-3">
              <p className="text-sm font-semibold text-amber-800">
                Aucun patient trouvé avec ce NISS
              </p>
              <p className="text-xs text-amber-700">
                Complétez les informations pour créer un nouveau dossier :
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="firstName" className="text-xs">Prénom</Label>
                  <Input
                    id="firstName"
                    placeholder="Prénom"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="lastName" className="text-xs">Nom</Label>
                  <Input
                    id="lastName"
                    placeholder="Nom"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                  />
                </div>
                <div className="col-span-2">
                  <Label htmlFor="manualBirthDate" className="text-xs">Date de naissance</Label>
                  <Input
                    id="manualBirthDate"
                    type="date"
                    max={format(new Date(), 'yyyy-MM-dd')}
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                  />
                </div>
              </div>
              <Button
                onClick={handleCreatePatient}
                disabled={isSearching || !firstName.trim() || !lastName.trim() || !birthDate}
                className="w-full gap-2"
              >
                {isSearching ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <UserPlus className="w-4 h-4" />
                )}
                Créer le patient
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}