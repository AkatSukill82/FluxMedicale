import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Loader2, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { ask } from '@/components/ask';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { recordAudit } from '@/lib/auditLog';
import { LANGUAGES } from '@/lib/patientEmailText';
import { findPatientsByNiss } from '@/lib/patientLookup';
import { plainError, statusOf } from '@/lib/plainError';
import { isMember } from '@/lib/practice';
import { usePermissions, PERMISSIONS } from '../../auth/RBACGuard';
import PatientCommunicationPanel from '../../communication/PatientCommunicationPanel';
import { nissValidator } from '../../eid/nissValidator';
import GDPRConsentManager from '../../gdpr/GDPRConsentManager';
import IdSupportButton from '../../idsupport/IdSupportButton';
import PrescriptionReminders from '../../prescriptions/PrescriptionReminders';
import { isDoctorAccount } from '@/lib/staff';
import { updatePatient } from '../../secretariat/secretariat';
import { ageText } from '../family';
import FamilySection, { telHref } from '../FamilySection';
import { ChoiceField, Field, TextField } from '../PatientField';
import { usePractice } from '../../cabinet/usePractice';
import {
  addressText, checkPatientForm, countryChoices, DMG_ELSEWHERE, DMG_HERE, formFromPatient, isSameAddress, nissOf, OFFICE_FIELDS, otherContacts, patientChanges,
} from '../patientFields';
import PatientSharing from '../PatientSharing';
import { useFamily } from '../useFamily';

const GENDERS = { female: 'Femme', male: 'Homme', other: 'Autre', unknown: 'Inconnu' };
const frenchDate = (value) => value.split('-').reverse().join('/');

function Block({ title, children }) {
  return (
    <section className="carte rounded-3xl bg-sidebar p-5">
      <h3 className="mb-3 text-lg font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/** Une ligne de lecture. Une valeur absente se remplit d'un geste, pour qui en a le droit. */
function Row({ label, field, value, onAdd, children }) {
  let shown = children || value;
  if (!value) {
    shown = onAdd
      ? <Button type="button" variant="link" className="-my-2 h-auto px-0 py-2 font-normal text-muted-foreground underline [@media(pointer:coarse)]:-my-3 [@media(pointer:coarse)]:py-3" aria-label={`Ajouter : ${label}`} onClick={() => onAdd(field)}>Ajouter</Button>
      : <span className="text-muted-foreground">Non renseigné</span>;
  }
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 whitespace-pre-line [overflow-wrap:anywhere]">{shown}</dd>
    </>
  );
}
const Rows = ({ children }) => <dl className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-4 gap-y-2.5 sm:grid-cols-[10.5rem_minmax(0,1fr)]">{children}</dl>;
const contactLink = 'rounded underline decoration-input underline-offset-4 hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** Réponses possibles à « Qui tient le DMG ? ». Une personne seule n'a pas de collègue à nommer. */
function useDmgChoices(current) {
  const { user, shared, members } = usePractice();
  const doctors = shared ? members.filter(({ role }) => role !== 'user') : [user].filter(Boolean);
  const choices = doctors.map((doctor) => [doctor.id, `Dr ${doctor.full_name || doctor.email}`]);
  if (current === DMG_HERE) choices.push([DMG_HERE, 'Au cabinet, médecin pas noté']);
  else if (current && current !== DMG_ELSEWHERE && !choices.some(([id]) => id === current)) choices.push([current, 'Un médecin qui a quitté le cabinet']);
  return [...choices, [DMG_ELSEWHERE, 'Pas au cabinet']];
}

/** @param {boolean} isOffice  le secrétariat ne complète que ses propres cases */
function Reading({ patient, canSeeMedical, isOffice, onAdd }) {
  const form = formFromPatient(patient);
  const row = (field) => ({ field, value: form[field], onAdd: isOffice && !OFFICE_FIELDS.includes(field) ? undefined : onAdd });
  const phoneLink = (number) => <a href={telHref(number)} className={`tabular ${contactLink}`}>{number}</a>;
  const age = ageText(form.birthDate);
  const others = otherContacts(patient);
  const dmg = useDmgChoices(form.dmg).find(([key]) => key === form.dmg)?.[1];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Block title="Identité">
        <Rows>
          <Row label="Nom" {...row('family')} />
          <Row label="Prénom" {...row('given')} />
          <Row label="Naissance" {...row('birthDate')}><span className="tabular">{form.birthDate && frenchDate(form.birthDate)}{age && `, ${age}`}</span></Row>
          <Row label="Sexe" field="gender" value={form.gender !== 'unknown' && GENDERS[form.gender]} onAdd={onAdd} />
          <Row label="Numéro national" {...row('niss')}><span className="tabular">{nissValidator.format(form.niss, true)}</span></Row>
        </Rows>
        {nissOf(patient) && <div className="mt-4"><IdSupportButton patient={patient} /></div>}
      </Block>
      <Block title="Coordonnées">
        <Rows>
          <Row label="GSM" {...row('mobile')}>{phoneLink(form.mobile)}</Row>
          <Row label="Fixe ou autre" {...row('phone')}>{phoneLink(form.phone)}</Row>
          {others.length > 0 && <Row label="Aussi noté" value={others.join('\n')} />}
          <Row label="E-mail" {...row('email')}>
            <a href={`mailto:${form.email}`} className={contactLink}>{form.email}</a>
            {form.langue !== 'fr' && <span className="block text-muted-foreground">{`Écrire en ${LANGUAGES.find(([code]) => code === form.langue)[1].toLowerCase()}`}</span>}
          </Row>
          <Row label="Adresse" field="street" value={addressText(form)} onAdd={onAdd} />
        </Rows>
      </Block>
      <Block title="Mutuelle">
        <Rows>
          <Row label="Mutuelle" {...row('mutuelle')} />
          <Row label="N° d'affiliation" {...row('numero_mutuelle')} />
        </Rows>
      </Block>
      <Block title={canSeeMedical ? 'Entourage et soins' : 'Entourage'}>
        <Rows>
          <Row label="Médecin traitant" {...row('attending_physician')} />
          {canSeeMedical && <Row label="DMG" {...row('dmg')}><span translate={/^Dr\b/.test(dmg) ? 'no' : undefined}>{dmg}</span></Row>}
          <Row label="Personne de confiance" {...row('trusted_name')} value={form.trusted_name || form.trusted_phone}>
            {[form.trusted_name, form.trusted_relation].filter(Boolean).join(', ')}
            {form.trusted_phone && <span className="block">{phoneLink(form.trusted_phone)}</span>}
          </Row>
          {canSeeMedical && <Row label="Volontés de soins" {...row('care_wishes')} />}
          {canSeeMedical && <Row label="Allergies" {...row('allergies')} />}
        </Rows>
      </Block>
    </div>
  );
}

function Editing({ form, errors, canEditMedical, isOffice, onChange, onSubmit, onCancel, isSaving, focusOn }) {
  const formRef = useRef(null);
  useEffect(() => {
    // Au doigt, le clavier ne s'ouvre que pour la case demandée.
    if (focusOn || window.matchMedia('(pointer: fine)').matches) formRef.current?.querySelector(`#fiche-${focusOn || 'family'}`)?.focus();
  }, [focusOn]);
  const dmgChoices = useDmgChoices(form.dmg);
  const field = (name) => ({ id: `fiche-${name}`, value: form[name], error: errors[name], onChange: (value) => onChange(name, value) });
  const area = (name, rows) => <Textarea id={`fiche-${name}`} rows={rows} value={form[name]} onChange={(e) => onChange(name, e.target.value)} />;
  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate aria-label="Fiche du patient">
      <div className="grid gap-4 lg:grid-cols-2">
        <Block title="Identité">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Nom" {...field('family')} />
            <TextField label="Prénom" {...field('given')} />
            <TextField label="Date de naissance" type="date" max={format(new Date(), 'yyyy-MM-dd')} {...field('birthDate')} />
            <ChoiceField label="Sexe" options={Object.entries(GENDERS)} {...field('gender')} />
            <TextField label="Numéro national" inputMode="numeric" maxLength={15} className="sm:col-span-2" {...field('niss')} />
          </div>
        </Block>
        <Block title="Coordonnées">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="GSM" type="tel" {...field('mobile')} />
            <TextField label="Fixe ou autre numéro" type="tel" {...field('phone')} />
            <div className="grid gap-4 sm:col-span-2 sm:grid-cols-[minmax(0,1fr)_9rem]">
              <TextField label="E-mail" type="email" {...field('email')} />
              <ChoiceField label="Langue" options={LANGUAGES} {...field('langue')} />
            </div>
            <TextField label="Rue et numéro" className="sm:col-span-2" {...field('street')} />
            <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-4 sm:col-span-2 sm:grid-cols-[7rem_minmax(0,1.4fr)_minmax(0,1fr)]">
              <TextField label="Code postal" {...field('postalCode')} />
              <TextField label="Commune" {...field('city')} />
              <ChoiceField label="Pays" options={countryChoices(form.country)} className="max-sm:col-span-2" {...field('country')} />
            </div>
          </div>
        </Block>
        <Block title="Mutuelle">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Mutuelle" {...field('mutuelle')} />
            <TextField label="N° d'affiliation" {...field('numero_mutuelle')} />
          </div>
        </Block>
        {!isOffice && <Block title={canEditMedical ? 'Entourage et soins' : 'Entourage'}>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Médecin traitant" className="sm:col-span-2" {...field('attending_physician')} />
            <TextField label="Personne de confiance" className="sm:col-span-2" {...field('trusted_name')} />
            <TextField label="Son lien avec le patient" {...field('trusted_relation')} />
            <TextField label="Son téléphone" type="tel" {...field('trusted_phone')} />
            {canEditMedical && (
              <>
                <ChoiceField label="Qui tient le DMG ?" options={dmgChoices} placeholder="Pas noté" className="sm:col-span-2" {...field('dmg')} />
                <Field id="fiche-care_wishes" label="Volontés de soins (déclaration anticipée, refus)" className="sm:col-span-2">{area('care_wishes', 3)}</Field>
                <Field id="fiche-allergies" label="Allergies" className="sm:col-span-2">
                  {area('allergies', 2)}
                  <p className="mt-1.5 text-sm text-muted-foreground">Séparez par des virgules. La réaction et la gravité se notent dans Antécédents.</p>
                </Field>
              </>
            )}
          </div>
        </Block>}
      </div>
      <div className="sticky bottom-0 z-10 -mx-4 mt-4 flex justify-end gap-2 border-t bg-background px-4 py-3 md:-bottom-6 md:-mb-6 lg:-mx-6 lg:px-6">
        <Button type="button" variant="outline" className="max-sm:flex-1" onClick={onCancel} disabled={isSaving}>Annuler</Button>
        <Button type="submit" className="max-sm:flex-1" disabled={isSaving}>{isSaving && <Loader2 className="animate-spin" />} Enregistrer</Button>
      </div>
    </form>
  );
}

/**
 * Identité, coordonnées, famille, accords et messages d'un patient.
 *
 * @param {boolean} [startEditing]   ouvrir directement la modification, demandée depuis l'en-tête
 * @param {() => void} [onStarted]   la demande est prise en compte
 * @param {(isDirty: boolean) => void} [onDirtyChange]  la saisie contient des changements pas encore enregistrés
 */
export default function FicheAdministrativeTab({ patient, startEditing = false, onStarted, onDirtyChange }) {
  const queryClient = useQueryClient();
  const { data: currentUser } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });
  const { hasPermission } = usePermissions(currentUser);
  const canEdit = hasPermission(PERMISSIONS.EDIT_PATIENTS);
  const canEditMedical = hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA);
  const canSeeMedical = hasPermission(PERMISSIONS.VIEW_MEDICAL_DATA);
  // Le secrétariat et l'infirmière corrigent la même chose : l'identité et la mutuelle.
  const isOffice = !!currentUser && !isDoctorAccount(currentUser);
  const family = useFamily(patient);

  // Saisie en cours : { before, form, focusOn }. `before` dit ce que la personne a vraiment changé.
  const [editing, setEditing] = useState(null);
  const [errors, setErrors] = useState({});
  const edit = useCallback((focusOn) => {
    const before = formFromPatient(patient);
    setErrors({});
    setEditing({ before, form: before, focusOn });
  }, [patient]);
  useEffect(() => {
    if (!startEditing || !canEdit) return;
    edit();
    onStarted?.();
  }, [startEditing, canEdit, edit, onStarted]);

  const isDirty = !!editing && Object.keys(patientChanges(patient, editing.form, editing.before)).length > 0;
  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  /** Pour le secrétariat, le serveur écrit la correction et sa trace. */
  const correct = async (target, changes, details) => {
    await updatePatient(target, changes);
    if (!isOffice) await recordAudit({ action: 'UPDATE_PATIENT_ADMIN', target_entity: 'Patient', target_id: target.id, patient_id: target.id, access_action: 'UPDATE', details });
  };

  /** Un parent, un enfant qui habitait au même endroit : proposer la même nouvelle adresse. */
  const offerSameAddress = async ([oldAddress], [newAddress]) => {
    if (!newAddress?.line?.length) return;
    const housemates = family.family.filter((member) => member.patient && isSameAddress(oldAddress, member.patient.address?.[0]) && !isSameAddress(newAddress, member.patient.address?.[0]));
    if (!housemates.length) return;
    const [first] = housemates;
    const isOne = housemates.length === 1;
    const isAccepted = await ask({
      title: isOne ? `Changer aussi l'adresse de ${first.name} ?` : 'Changer aussi l\'adresse de ces personnes ?',
      text: isOne ? `${first.label}, à la même adresse jusqu'ici.` : 'Elles étaient à la même adresse jusqu\'ici.',
      items: isOne ? undefined : housemates.map((member) => `${member.name}, ${member.label.toLowerCase()}`),
      confirm: isOne ? 'Changer son adresse' : 'Changer leur adresse', cancel: 'Non',
    });
    if (!isAccepted) return;
    const { line, postalCode, city, country } = newAddress;
    const results = await Promise.allSettled(housemates.map(({ patient: relative }) => {
      const [current, ...others] = relative.address;
      return correct(relative, { address: [{ ...current, line, postalCode, city, country }, ...others] }, 'Adresse changée avec celle d\'un proche');
    }));
    ['patient', 'allPatients', 'family'].forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
    const failed = housemates.filter((_, i) => results[i].status === 'rejected');
    if (failed.length) {
      toast.error(`L'adresse n'a pas changé pour ${failed.map((member) => member.name).join(', ')}`, { description: plainError(results.find((r) => r.status === 'rejected').reason) });
    } else toast.success(isOne ? `Adresse de ${first.name} changée` : `Adresse changée pour ${housemates.length} proches`);
  };

  const save = useMutation({
    mutationFn: async (changes) => {
      const niss = nissValidator.normalize(editing.form.niss);
      if (changes.identifier && niss) {
        const { matches, truncated } = await findPatientsByNiss(niss);
        if (matches.some((match) => match.id !== patient.id)) throw new Error('Ce numéro national se trouve déjà dans un autre dossier.');
        if (truncated) throw new Error('La recherche d\'un autre dossier avec ce numéro national n\'est pas complète. Laissez l\'ancien numéro, puis réessayez plus tard.');
      }
      const oldAddresses = patient.address || [];
      await correct(patient, changes, `Fiche modifiée : ${Object.keys(changes).join(', ')}`);
      // Le dossier à jour d'abord : la lecture ne doit pas remontrer l'ancienne valeur.
      await queryClient.invalidateQueries({ queryKey: ['patient', patient.id] });
      ['allPatients', 'family'].forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
      return { changes, oldAddresses };
    },
    onSuccess: ({ changes, oldAddresses }) => {
      toast.success('Fiche enregistrée');
      setEditing(null);
      if (changes.address) offerSameAddress(oldAddresses, changes.address);
    },
    onError: (error) => {
      const isNotShared = statusOf(error) === 403 && patient.cabinet_id == null && isMember(currentUser);
      toast.error("La fiche n'a pas été enregistrée. Votre saisie est conservée.", {
        description: isNotShared
          ? 'Cet ancien dossier n\'est pas encore rattaché au cabinet. L\'administrateur le fait dans Utilisateurs, onglet Cabinets : ouvrir la liste des personnes, puis « Enregistrer ».'
          : plainError(error),
        duration: 12000,
      });
    },
  });

  const submit = (event) => {
    event.preventDefault();
    if (save.isPending) return;
    const found = checkPatientForm(editing.form, editing.before);
    setErrors(found);
    const [first] = Object.keys(editing.form).filter((name) => found[name]);
    const changes = patientChanges(patient, editing.form, editing.before);
    if (first) document.getElementById(`fiche-${first}`)?.focus();
    else if (!Object.keys(changes).length) setEditing(null);
    else save.mutate(changes);
  };
  const cancel = async () => {
    if (!isDirty || await ask({ title: 'Annuler vos changements ?', confirm: 'Annuler les changements', cancel: 'Continuer' })) setEditing(null);
  };
  const change = (name, value) => {
    setEditing((current) => ({ ...current, form: { ...current.form, [name]: value } }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  };

  if (editing) {
    return (
      <Editing
        form={editing.form} errors={errors} focusOn={editing.focusOn} canEditMedical={canEditMedical} isOffice={isOffice}
        onChange={change} onSubmit={submit} onCancel={cancel} isSaving={save.isPending}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        {canEdit && <Button onClick={() => edit()}><Pencil /> Modifier la fiche</Button>}
        <Reading patient={patient} canSeeMedical={canSeeMedical} isOffice={isOffice} onAdd={canEdit ? edit : undefined} />
      </div>
      <FamilySection patient={patient} family={family} canEdit={canEdit && !isOffice} />
      <PatientSharing patient={patient} />
      <GDPRConsentManager patient={patient} onUpdate={() => queryClient.invalidateQueries({ queryKey: ['patient', patient.id] })} />
      {canSeeMedical && <PrescriptionReminders patient={patient} />}
      <PatientCommunicationPanel patient={patient} />
    </div>
  );
}
