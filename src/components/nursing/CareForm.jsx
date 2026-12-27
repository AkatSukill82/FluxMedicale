import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { plainError } from '@/lib/plainError';
import { isDoctorAccount } from '@/lib/staff';
import { usePractice } from '../cabinet/usePractice';
import { appointmentToUpdate } from '../consultation/appointments';
import { vitalSignsPayload } from '../consultation/consultationPayload';
import { keepRecord, newAttempt } from '../consultation/keepRecord';
import VitalSignsInput from '../consultation/VitalSignsInput';
import { COMMON_VACCINES } from '../vaccinations/commonVaccines';
import { actOf, BY_PROCEDURE, needsDoctor, PLACES } from './acts';
import ActPicker from './ActPicker';
import { OrderText } from './CareText';
import { callNursing } from './useNursing';

const MEASURED = ['parametres', 'suivi', 'tension24', 'spirometrie'];
const toInput = (date) => format(date, "yyyy-MM-dd'T'HH:mm");
const EMPTY_WOUND = { endroit: '', longueur_mm: '', largeur_mm: '', aspect: '', pansement: '' };
const woundFrom = (values) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, key.endsWith('_mm') ? Number(value) || undefined : value.trim()]).filter(([, value]) => value));

function Field({ id, label, className, ...props }) {
  return <div className={className}><Label htmlFor={id}>{label}</Label><Input id={id} className="mt-1" {...props} /></div>;
}

/**
 * Ce que l'infirmière vient de faire, en une seule saisie : les demandes du médecin qu'elle a suivies, les autres soins,
 * et selon le soin les mesures, la plaie ou le vaccin.
 *
 * @param {object[]} orders  demandes en cours pour ce patient
 * @param {object} [care]  un de ses soins du jour, à corriger : l'heure, le lieu et le texte
 */
export default function CareForm({ patient, user, orders, care, onDirtyChange, onDone }) {
  const queryClient = useQueryClient();
  const { members } = usePractice();
  const doctors = useMemo(() => members.filter(isDoctorAccount), [members]);
  const [attempt] = useState(newAttempt);
  const [start] = useState(() => ({ at: toInput(care ? new Date(care.fait_le) : new Date()), place: care?.lieu || 'cabinet', text: care?.observations || '' }));
  const [at, setAt] = useState(start.at);
  const [place, setPlace] = useState(start.place);
  const [text, setText] = useState(start.text);
  const [followed, setFollowed] = useState([]);
  const [others, setOthers] = useState([]);
  const [wound, setWound] = useState(() => ({ ...EMPTY_WOUND, ...Object.fromEntries(Object.entries(care?.plaie || {}).map(([key, value]) => [key, String(value)])) }));
  const [vitals, setVitals] = useState({});
  const [vaccine, setVaccine] = useState({ name: '', lot: '', next: '' });
  const [doctorId, setDoctorId] = useState('');
  const [byProcedure, setByProcedure] = useState(false);
  const [isFlagged, setIsFlagged] = useState(false);

  const acts = care ? care.actes : [...new Set([...orders.filter(({ id }) => followed.includes(id)).map(({ acte }) => acte), ...others])];
  const uncovered = others.filter((act) => needsDoctor(act) && !orders.some((order) => followed.includes(order.id) && order.acte === act));
  const mayUseProcedure = uncovered.length > 0 && uncovered.every((act) => BY_PROCEDURE.includes(act));
  const isProcedure = mayUseProcedure && byProcedure;
  const needsName = !care && ((uncovered.length > 0 && !isProcedure) || isFlagged);
  const doctor = doctors.find(({ id }) => id === doctorId) || (doctors.length === 1 ? doctors[0] : null);
  const hasMeasures = !care && acts.some((act) => MEASURED.includes(act));
  const hasVaccine = !care && acts.includes('vaccin');

  const isDirty = acts.length > 0 && !care ? true : text !== start.text || at !== start.at || place !== start.place;
  useEffect(() => { onDirtyChange(isDirty); }, [isDirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const save = useMutation({
    mutationFn: async () => {
      const when = new Date(at).toISOString();
      const base = { patient_id: patient.id, at: when, lieu: place, observations: text, plaie: acts.includes('plaie') ? woundFrom(wound) : undefined };
      if (care) return callNursing('save_care', { ...base, care_id: care.id });
      const known = COMMON_VACCINES.find(({ name }) => name === vaccine.name);
      await callNursing('save_care', {
        ...base, ref: attempt.ref, actes: acts, order_ids: followed, base: isProcedure ? 'procedure' : uncovered.length ? 'orale' : '',
        ...(needsName && { doctor_id: doctor.id }), a_voir: isFlagged,
        observations: [hasVaccine && [`Vaccin : ${vaccine.name}`, vaccine.lot.trim() && `lot ${vaccine.lot.trim()}`].filter(Boolean).join(', '), text].filter(Boolean).join('\n'),
      });
      // Le soin est noté. Ce qui suit se retrouve par sa référence si la connexion coupe.
      const keep = (entity, name, values) => keepRecord(base44.entities[entity], attempt.records, name, values, { ref: `${attempt.ref}/${name}` });
      const measured = hasMeasures && vitalSignsPayload(vitals, { patientId: patient.id, at: when });
      if (measured) await keep('VitalSigns', 'vitals', { ...Object.fromEntries(Object.entries(measured).filter(([, value]) => value !== undefined)), measured_by: user.email });
      if (hasVaccine) {
        await keep('Vaccination', 'vaccination', {
          patient_id: patient.id, vaccine_name: vaccine.name, vaccine_type: known?.type || 'AUTRE', vaccination_date: at.slice(0, 10), administered_by: user.full_name || user.email,
          ...(vaccine.lot.trim() && { lot_number: vaccine.lot.trim() }), ...(vaccine.next && { next_dose_date: vaccine.next }),
        });
      }
      // Son rendez-vous du jour est fait. L'agenda se corrige à la main si cela échoue.
      await base44.entities.RendezVous.filter({ patient_id: patient.id, date: at.slice(0, 10), medecin_assigne: user.email }, 'heure_debut', 20)
        .then((all) => { const rdv = appointmentToUpdate(all, user.email, 'Terminé'); return rdv && base44.entities.RendezVous.update(rdv.id, { statut: 'Terminé' }); }).catch(() => null);
      return null;
    },
    onSuccess: () => {
      toast.success(care ? 'Soin corrigé' : 'Soin enregistré');
      onDirtyChange(false);
      onDone();
    },
    onError: (error) => toast.error("Le soin n'est pas entièrement enregistré. Votre saisie est conservée : réessayez.", { description: plainError(error) }),
    onSettled: () => { for (const key of ['nursing', 'vitalSigns', 'measures', 'vaccinations', 'recalls', 'agendaData', 'rendezvous', 'toFix']) queryClient.invalidateQueries({ queryKey: [key] }); },
  });

  const toggle = (list, set) => (key) => set(list.includes(key) ? list.filter((each) => each !== key) : [...list, key]);
  const canSave = acts.length > 0 && !!at && (!needsName || !!doctor) && (!hasVaccine || !!vaccine.name.trim()) && (!acts.includes('autre') || !!text.trim());
  const setWoundField = (key) => (event) => setWound((prev) => ({ ...prev, [key]: event.target.value }));

  return (
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
      {!care && orders.length > 0 && (
        <fieldset className="space-y-1.5">
          <legend className="mb-1.5 font-semibold">Demandé par le médecin</legend>
          {orders.map((order) => (
            <label key={order.id} className="flex cursor-pointer items-start gap-3 rounded-xl bg-orange-50 p-3">
              <Checkbox className="mt-0.5" checked={followed.includes(order.id)} onCheckedChange={() => toggle(followed, setFollowed)(order.id)} />
              <OrderText order={order} />
            </label>
          ))}
        </fieldset>
      )}
      {care ? <p className="font-medium">{acts.map((act, i) => <React.Fragment key={act}>{i > 0 && ', '}<span>{actOf(act).label}</span></React.Fragment>)}</p> : (
        <div>
          <p className="mb-1.5 font-semibold">{orders.length > 0 ? 'Autre soin' : 'Soin fait'}</p>
          <ActPicker label="Soin fait" chosen={others} onToggle={toggle(others, setOthers)} />
        </div>
      )}
      {uncovered.length > 0 && (
        <div className="space-y-2 rounded-xl bg-yellow-50 p-3">
          <p className="font-medium">{isProcedure ? 'Fait selon la procédure écrite du cabinet.' : "Ce soin demande l'accord d'un médecin. Qui vous l'a demandé ?"}</p>
          {mayUseProcedure && (
            <label className="flex min-h-9 cursor-pointer items-center gap-3 text-sm"><Checkbox checked={byProcedure} onCheckedChange={(on) => setByProcedure(on === true)} /> Selon la procédure écrite du cabinet</label>
          )}
          {!isProcedure && <p className="text-sm text-muted-foreground">Ce médecin devra le confirmer dans FluxMed.</p>}
        </div>
      )}
      {hasVaccine && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <Field id="soin-vaccin" label="Vaccin donné" list="soin-vaccins" required maxLength={120} value={vaccine.name} onChange={(e) => setVaccine({ ...vaccine, name: e.target.value })} />
            <datalist id="soin-vaccins">{COMMON_VACCINES.map(({ name }) => <option key={name} value={name} />)}</datalist>
          </div>
          <Field id="soin-lot" label="Numéro de lot" maxLength={60} value={vaccine.lot} onChange={(e) => setVaccine({ ...vaccine, lot: e.target.value })} />
          <Field id="soin-dose" label="Dose suivante, si prévue" type="date" min={at.slice(0, 10)} value={vaccine.next} onChange={(e) => setVaccine({ ...vaccine, next: e.target.value })} />
        </div>
      )}
      {hasMeasures && <VitalSignsInput data={vitals} onChange={setVitals} patientBirthDate={patient.birthDate} patientGender={patient.gender} at={at ? new Date(at) : undefined} />}
      {acts.includes('plaie') && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field id="plaie-endroit" label="Endroit de la plaie" className="col-span-2" maxLength={200} value={wound.endroit} onChange={setWoundField('endroit')} />
          <Field id="plaie-longueur" label="Longueur (mm)" type="number" inputMode="numeric" min={1} max={1000} value={wound.longueur_mm} onChange={setWoundField('longueur_mm')} />
          <Field id="plaie-largeur" label="Largeur (mm)" type="number" inputMode="numeric" min={1} max={1000} value={wound.largeur_mm} onChange={setWoundField('largeur_mm')} />
          <Field id="plaie-aspect" label="Aspect" className="col-span-2" maxLength={500} placeholder="Propre, rouge, suintante" value={wound.aspect} onChange={setWoundField('aspect')} />
          <Field id="plaie-pansement" label="Pansement posé" className="col-span-2" maxLength={300} value={wound.pansement} onChange={setWoundField('pansement')} />
        </div>
      )}
      <div className="space-y-1">
        <Label htmlFor="soin-texte">Observations</Label>
        <Textarea id="soin-texte" rows={3} maxLength={4800} required={acts.includes('autre')} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ce que vous avez fait et constaté" className="min-h-0 resize-none py-2.5 [field-sizing:content]" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="soin-heure" label="Date et heure" type="datetime-local" required max={toInput(new Date())} value={at} onChange={(e) => setAt(e.target.value)} />
        <div>
          <Label htmlFor="soin-lieu">Où</Label>
          <Select value={place} onValueChange={setPlace}>
            <SelectTrigger id="soin-lieu" className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>{PLACES.map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      {!care && (
        <label className="flex min-h-9 cursor-pointer items-center gap-3"><Checkbox checked={isFlagged} onCheckedChange={(on) => setIsFlagged(on === true)} /> Demander au médecin de le lire</label>
      )}
      {needsName && (
        <div>
          <Label htmlFor="soin-medecin">Médecin</Label>
          <Select value={doctor?.id || ''} onValueChange={setDoctorId}>
            <SelectTrigger id="soin-medecin" className="mt-1"><SelectValue placeholder="Choisissez le médecin" /></SelectTrigger>
            <SelectContent>{doctors.map(({ id, full_name: name, email }) => <SelectItem key={id} value={id}>{`Dr ${name || email}`}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      )}
      <div className="flex justify-end gap-2 border-t pt-4">
        {care && <Button type="button" size="lg" variant="outline" onClick={onDone}>Annuler</Button>}
        <Button type="submit" size="lg" disabled={!canSave || save.isPending}>{save.isPending ? <Loader2 className="animate-spin" /> : <Check />} {care ? 'Enregistrer la correction' : 'Enregistrer le soin'}</Button>
      </div>
    </form>
  );
}
