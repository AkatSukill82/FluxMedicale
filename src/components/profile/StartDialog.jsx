import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { checkInami } from '@/lib/inami';
import { cleanName, isLoginName } from '@/lib/names';
import { plainError } from '@/lib/plainError';
import { formatCents } from '../facturation/invoiceUtils';
import { useSpecialistRates } from '../facturation/specialistRates';
import { getOfficialRate } from '../facturation/tarifs';
import { validateIBAN, validatePhone } from '../utils/validators';
import { identityOf, isNumberLocked, saveAccount, saveInami, usualCode } from './identity';
import IdentityFields from './IdentityFields';

/** Première utilisation : ce qu'il faut pour que les ordonnances, les tarifs et les lettres soient justes. */
export default function StartDialog({ user, onClose }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(() => ({
    ...identityOf(user),
    nom: isLoginName(user) ? '' : user.full_name,
    adresse_cabinet: user.adresse_cabinet || '',
    telephone_cabinet: user.telephone_cabinet || '',
    iban: user.iban || '',
  }));
  const [offersUsual, setOffersUsual] = useState(true);
  const [isChecked, setIsChecked] = useState(false); // les erreurs ne s'affichent qu'après un premier essai
  const change = (changes) => setForm((known) => ({ ...known, ...changes }));

  useSpecialistRates();
  const code = usualCode(form);
  const rate = code && getOfficialRate(code);
  const canOfferUsual = !!rate && !user.prestations_habituelles?.length;

  const errors = {
    nom: !cleanName(form.nom) && 'Indiquez votre prénom et votre nom.',
    numero_inami: !isNumberLocked(user) && checkInami(form.numero_inami).error,
    specialite: !form.specialite && 'Choisissez votre spécialité.',
    adresse_cabinet: !form.adresse_cabinet.trim() && 'Indiquez l’adresse de votre cabinet.',
    telephone_cabinet: !validatePhone(form.telephone_cabinet) && 'Ce numéro de téléphone n’est pas complet.',
    iban: form.iban.trim() && !validateIBAN(form.iban) && 'Ce numéro de compte n’est pas correct.',
  };
  const shown = isChecked ? Object.values(errors).filter(Boolean) : [];

  const save = useMutation({
    mutationFn: async () => {
      await saveInami(user.numero_inami, form.numero_inami);
      await saveAccount(user, { iban: form.iban.trim(), bic: user.bic });
      await base44.auth.updateMe({
        ...(form.nom !== user.full_name && { nom_affiche: cleanName(form.nom) }),
        specialite: form.specialite,
        accredite: form.accredite,
        adresse_cabinet: form.adresse_cabinet.trim(),
        telephone_cabinet: form.telephone_cabinet.trim(),
        ...(canOfferUsual && offersUsual && { prestations_habituelles: [code] }),
      });
    },
    onSuccess: () => {
      toast.success('C’est prêt', { description: 'Tout se change dans Paramètres, « Mon profil ».' });
      onClose();
    },
    onError: (error) => toast.error('Ce n’est pas enregistré', { description: plainError(error) }),
    // Le numéro peut être gardé même si la suite a échoué.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['currentUser'] }),
  });
  const submit = (event) => {
    event.preventDefault();
    setIsChecked(true);
    if (!Object.values(errors).some(Boolean)) save.mutate();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <form onSubmit={submit} noValidate className="space-y-5">
          <DialogHeader>
            <DialogTitle>Pour commencer</DialogTitle>
            <DialogDescription>FluxMed s&apos;adapte à votre métier : tarifs, ordonnances et lettres.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="debut-nom">Prénom et nom</Label>
            <Input id="debut-nom" autoComplete="name" maxLength={80} placeholder="Claire Fontaine" value={form.nom} onChange={(e) => change({ nom: e.target.value })} />
            <p className="text-sm text-muted-foreground">Ils s&apos;impriment sur vos papiers. L&apos;app ajoute « Dr » elle-même.</p>
          </div>
          <IdentityFields value={form} onChange={change} isNumberLocked={isNumberLocked(user)} />
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="debut-adresse">Adresse du cabinet</Label>
              <Input id="debut-adresse" autoComplete="street-address" placeholder="Rue, numéro, code postal et commune" value={form.adresse_cabinet} onChange={(e) => change({ adresse_cabinet: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="debut-telephone">Téléphone du cabinet</Label>
              <Input id="debut-telephone" type="tel" autoComplete="tel" value={form.telephone_cabinet} onChange={(e) => change({ telephone_cabinet: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="debut-iban">Numéro de compte, facultatif</Label>
              <Input id="debut-iban" autoComplete="off" placeholder="BE00 0000 0000 0000" className="tabular" value={form.iban} onChange={(e) => change({ iban: e.target.value })} />
            </div>
          </div>
          {canOfferUsual && (
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-secondary px-4 py-3">
              <Checkbox className="mt-1" checked={offersUsual} onCheckedChange={(on) => setOffersUsual(on === true)} />
              <span>
                Préparer ma facture à chaque consultation
                <span className="tabular block text-sm text-muted-foreground">Code {code}, {formatCents(rate.honorarium)}. Vous pourrez toujours le changer.</span>
              </span>
            </label>
          )}
          {shown.length > 0 && <ul role="alert" className="space-y-1 text-sm text-destructive">{shown.map((error) => <li key={error}>{error}</li>)}</ul>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Plus tard</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Enregistrement…' : 'Enregistrer'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
