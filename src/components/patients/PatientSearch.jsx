import React, { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Search } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { cn } from '@/lib/utils';
import { createPageUrl } from '@/utils';
import { getPatientDisplayName, getRdvPatientName } from '../agenda/agendaUtils';
import { useI18n } from '../i18n/i18nContext';
import { useOfflinePatients } from '../offline/useOfflineData';
import { matchesPatient } from './patientMatch';

const MAX_RESULTS = 7;
const frenchDate = (value) => value?.split('-').reverse().join('/') || '';

/**
 * Recherche d'un patient par nom, prénom ou NISS. Vide, elle propose les patients attendus aujourd'hui.
 * Flèches et Entrée ouvrent le dossier sans quitter le clavier.
 *
 * @param {boolean} [large]  version de l'accueil
 */
export default function PatientSearch({ large = false, className }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const listId = useId();
  const inputRef = useRef(null);
  const [text, setText] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [active, setActive] = useState(0);
  // La patientèle n'est chargée qu'au premier usage de la recherche.
  const [isUsed, setIsUsed] = useState(false);

  // À l'accueil, avec un clavier : on tape tout de suite un nom. La liste attend une lettre ou un clic ;
  // au doigt, rien ne s'ouvre, sinon le clavier de la tablette cacherait la page.
  const isQuiet = useRef(false);
  useEffect(() => {
    if (!large || !window.matchMedia('(hover: hover) and (pointer: fine)').matches || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
    isQuiet.current = true;
    inputRef.current?.focus({ preventScroll: true });
    isQuiet.current = false;
  }, [large]);

  // Toute la patientèle : la recherche doit aussi trouver les anciens dossiers.
  const { data: patients = [], isLoading, isError } = useOfflinePatients('-created_date', 5000, { enabled: isUsed });
  const today = format(new Date(), 'yyyy-MM-dd');
  const { data: appointments = [] } = useQuery({
    queryKey: ['today-appointments', today],
    queryFn: () => base44.entities.RendezVous.filter({ date: today }, 'heure_debut'),
    enabled: isUsed,
  });

  const term = text.trim();
  const results = term.length >= 2
    ? patients.filter((p) => matchesPatient(p, term)).slice(0, MAX_RESULTS)
      .map((p) => ({ id: p.id, name: getPatientDisplayName(p) || 'Patient sans nom', detail: frenchDate(p.birthDate) }))
    : term ? [] : appointments.filter((a) => a.patient_id && a.statut !== 'Annulé').slice(0, MAX_RESULTS)
      .map((a) => ({ id: a.patient_id, key: a.id, name: getRdvPatientName(a, patients), detail: a.heure_debut }));

  const open = (patientId) => {
    setText('');
    setIsOpen(false);
    inputRef.current?.blur();
    navigate(createPageUrl(`Patients?patient=${patientId}`));
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape') setIsOpen(false);
    else if (event.key === 'Enter') {
      event.preventDefault();
      if (isOpen && results[active]) open(results[active].id);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setIsUsed(true);
      setIsOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((index) => (results.length ? (index + step + results.length) % results.length : 0));
    }
  };

  const message = term.length >= 2 && results.length === 0
    && (isLoading ? 'Recherche…' : isError ? "La liste des patients n'a pas pu être chargée." : 'Aucun patient de ce nom.');

  return (
    <div role="search" className={cn('relative', className)}>
      <Search className={cn('pointer-events-none absolute top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground', large ? 'left-5' : 'left-3.5')} />
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        autoComplete="off"
        spellCheck={false}
        aria-label={t('dashboard.searchPlaceholder')}
        aria-expanded={isOpen && results.length > 0}
        aria-controls={listId}
        aria-activedescendant={isOpen && results[active] ? `${listId}-${active}` : undefined}
        placeholder={large ? t('dashboard.searchPlaceholder') : t('nav.searchPatient')}
        value={text}
        onChange={(event) => { setText(event.target.value); setActive(0); setIsUsed(true); setIsOpen(true); }}
        onFocus={() => { if (!isQuiet.current) { setIsUsed(true); setIsOpen(true); } }}
        onClick={() => { setIsUsed(true); setIsOpen(true); }}
        onBlur={() => setIsOpen(false)}
        onKeyDown={onKeyDown}
        className={cn(
          'w-full rounded-full border border-transparent bg-secondary outline-none transition-colors placeholder:text-muted-foreground hover:border-border focus:border-blush-deep focus:bg-card focus:ring-4 focus:ring-blush-soft',
          large ? 'h-[3.75rem] pl-14 pr-5 text-lg' : 'h-11 pl-11 pr-4 text-sm'
        )}
      />
      {isOpen && (results.length > 0 || message) && (
        <div className="absolute z-30 mt-2 w-full overflow-hidden rounded-2xl border bg-popover p-1.5 text-left shadow-lg">
          {!term && <p className="px-3 pb-1 pt-1.5 text-sm text-muted-foreground">Attendus aujourd&apos;hui</p>}
          {message && <p role="status" className="px-3 py-2.5 text-sm text-muted-foreground">{message}</p>}
          <ul id={listId} role="listbox" aria-label="Patients">
            {results.map((patient, index) => (
              <li
                key={patient.key || patient.id}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                // Avant que le champ ne perde la main, qui fermerait la liste.
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => open(patient.id)}
                className={cn(
                  'flex cursor-pointer items-baseline justify-between gap-4 rounded-xl px-3 [@media(pointer:coarse)]:py-3',
                  large ? 'py-2.5' : 'py-2',
                  index === active && 'bg-accent'
                )}
              >
                <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{patient.name}</span>
                <span className="tabular shrink-0 text-sm text-muted-foreground">{patient.detail}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
