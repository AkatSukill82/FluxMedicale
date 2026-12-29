import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { Armchair, Bandage, CalendarX, Check, ClipboardList, CreditCard, DoorOpen, Ellipsis, FileCheck, FolderOpen, Globe, Link2, Move, Pencil, RotateCcw, Stethoscope, UserCheck, Video } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { videoLink } from '@/lib/videoLink';
import { createPageUrl } from '@/utils';
import { describeStatus } from '../questionnaire/answers';
import { enAttente, getPatientDisplayName, peutArriver, proposerPatients } from './agendaUtils';
import ReminderLine from './ReminderLine';
import { tr } from '@/i18n/translate';

const COULEURS = {
  Consultation: 'bg-purple-200 text-purple-950',
  'Contrôle': 'bg-green-200 text-green-950',
  Vaccination: 'bg-amber-200 text-amber-950',
  Bilan: 'bg-orange-200 text-orange-950',
  'Téléconsultation': 'bg-sky-200 text-sky-950',
  'Soin infirmier': 'bg-blue-200 text-blue-950',
  Urgence: 'bg-red-600 text-white',
};

const couleur = (rdv) => {
  if (['Annulé', 'Report'].includes(rdv.statut)) return 'border border-dashed border-input bg-card text-muted-foreground line-through';
  if (rdv.statut === 'Terminé') return 'bg-secondary text-muted-foreground';
  return COULEURS[rdv.type_consultation] || COULEURS.Consultation;
};

/**
 * Un rendez-vous de la grille. Le toucher montre ce qu'on peut faire.
 *
 * @param {boolean} court    trop peu de hauteur pour plus d'une ligne
 * @param {boolean} detaille vue du jour : le type et le motif suivent le nom
 * @param {object} [questionnaire] questionnaire du jour de ce patient, sans ses réponses
 * @param {string} [origine]  nom de l'agenda externe d'où vient ce rendez-vous
 * @param {boolean} [canBill]  secrétariat qui facture pour un médecin
 * @param {boolean} [canPrepare]  secrétariat : écrit la consultation avant la visite
 * @param {object} [preparee]  consultation déjà préparée pour ce rendez-vous : { par, id si elle est à cette personne }
 * @param {boolean} [canCare]  infirmière : note un soin
 * @param {string} [lieux]  noms de la salle et de l'appareil réservés
 * @param {(rdv: object) => void} onCancelNext  annule celui-ci et la suite de sa série
 */
export default function AgendaEvent({ rdv, nom, patients, court, detaille, canConsult, canBill, canPrepare, preparee, canCare, praticien, lieux, onEdit, onCancel, onCancelNext, onRestore, onArrival, onStartMove, questionnaire, onQuestionnaire, origine, onLinkPatient, onDragStart, onDragEnd }) {
  const [ouvert, setOuvert] = useState(false);
  const estAnnule = ['Annulé', 'Report'].includes(rdv.statut);
  const heures = rdv.heure_fin ? `${rdv.heure_debut} - ${rdv.heure_fin}` : rdv.heure_debut;
  const statut = rdv.statut === 'Report' ? 'Reporté' : rdv.statut || 'Planifié';
  const attend = enAttente(rdv);
  const estSoin = rdv.type_consultation === 'Soin infirmier';
  // Il se change dans l'autre agenda : ici, ni nouvelle heure ni annulation.
  const estExterne = !!rdv.agenda_lien_id;
  const enSerie = !!rdv.serie_id && rdv.serie_total > 1;
  const estEnLigne = rdv.source === 'en_ligne';
  const video = canConsult && !estAnnule && rdv.type_consultation === 'Téléconsultation' && videoLink(rdv.lien_video);
  const estPasse = rdv.date < format(new Date(), 'yyyy-MM-dd');
  const avant = ['Planifié', 'Confirmé'].includes(rdv.statut || 'Planifié') && !estPasse;
  // Une fois préparée, seule la personne qui l'a écrite la corrige, tant que le médecin ne l'a pas ouverte.
  const peutPreparer = canPrepare && !!rdv.patient_id && avant && !estSoin && (!preparee || !!preparee.id);
  const puis = (action) => () => { setOuvert(false); action(rdv); };

  return (
    <Popover open={ouvert} onOpenChange={setOuvert}>
      <PopoverTrigger asChild>
        <button
          type="button" draggable={!estAnnule && !estExterne}
          onDragStart={(event) => { setOuvert(false); onDragStart(event, rdv); }} onDragEnd={onDragEnd}
          aria-label={`${rdv.heure_debut}, ${nom}, ${tr(rdv.type_consultation)}, ${attend ? `arrivé à ${rdv.arrive_a}` : tr(statut)}${estExterne ? `, ${tr('autre agenda')}` : ''}${estEnLigne ? `, ${tr('pris en ligne')}` : ''}`}
          className={cn(
            'flex h-full min-h-0 w-full items-start gap-1 overflow-hidden rounded-md px-2 text-left text-xs leading-[1.15rem] transition-shadow hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            court ? 'items-center py-0' : 'py-1',
            couleur(rdv), (rdv.statut === 'En cours' || attend) && 'ring-2 ring-inset ring-primary',
          )}
        >
          {rdv.statut === 'Terminé' && <Check className={cn('h-3.5 w-3.5 shrink-0', !court && 'mt-0.5')} />}
          {attend && <Armchair className={cn('h-3.5 w-3.5 shrink-0', !court && 'mt-0.5')} />}
          {estExterne && <Link2 className={cn('h-3.5 w-3.5 shrink-0', !court && 'mt-0.5')} />}
          {estEnLigne && <Globe className={cn('h-3.5 w-3.5 shrink-0', !court && 'mt-0.5')} />}
          {preparee && <FileCheck className={cn('h-3.5 w-3.5 shrink-0', !court && 'mt-0.5')} />}
          <span className={cn('min-w-0', court ? 'truncate' : 'line-clamp-2 [overflow-wrap:anywhere]')}>
            {/* Colonnes étroites : la grille donne déjà l'heure, la place va au nom. */}
            <span className={cn('tabular', !detaille && 'max-lg:hidden')}>{rdv.heure_debut} </span>
            <strong className="font-semibold">{nom}</strong>
            {detaille && `, ${[rdv.type_consultation.toLowerCase(), rdv.motif].filter(Boolean).join(' : ')}`}
            {detaille && lieux && <span translate="no">{`, ${lieux}`}</span>}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 space-y-3 text-sm" side={detaille ? 'bottom' : 'right'} align="start" collisionPadding={12}>
        <div>
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-lg font-semibold">{nom}</h3>
            {rdv.patient_id && !estAnnule && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="-mr-2 -mt-2 shrink-0" aria-label="Autres actions"><Ellipsis /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={puis(onQuestionnaire)}><ClipboardList /> Questionnaire avant la visite</DropdownMenuItem>
                  {enSerie && avant && <DropdownMenuItem onSelect={puis(onCancelNext)}><CalendarX /> Annuler aussi les suivants</DropdownMenuItem>}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
          <p className="tabular text-muted-foreground">{heures}, {rdv.type_consultation.toLowerCase()}, {attend ? `arrivé à ${rdv.arrive_a}` : statut.toLowerCase()}</p>
          {rdv.motif && <p className="mt-1">{rdv.motif}</p>}
          {enSerie && <p className="mt-1 text-muted-foreground">{`Rendez-vous ${rdv.serie_rang} sur ${rdv.serie_total}`}</p>}
          {lieux && <p className="mt-1 flex items-start gap-1.5"><DoorOpen aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /><span translate="no">{lieux}</span></p>}
          {questionnaire && <p className="mt-1 font-medium">{describeStatus(questionnaire)}</p>}
          {preparee && <p className="mt-1 font-medium text-green-800">{`Consultation préparée par ${preparee.par}`}</p>}
          {rdv.medecin_assigne && <p className="mt-1 text-muted-foreground">Avec <span translate="no">{praticien || rdv.medecin_assigne.split('@')[0]}</span></p>}
          {estExterne && (
            <p className="mt-1 text-muted-foreground">
              {origine ? <>Vient de « <span translate="no">{origine}</span> ».</> : <>Vient d&apos;un autre agenda.</>} Changez l&apos;heure là-bas.
            </p>
          )}
          {estEnLigne && <p className="mt-1 text-muted-foreground">Pris en ligne par le patient.</p>}
          {!rdv.patient_id && !estExterne && (
            <p className="mt-1 text-muted-foreground">
              {rdv.patient_telephone && `Tél. ${rdv.patient_telephone}. `}Réservation sans dossier : choisissez le patient avec « Modifier ».
            </p>
          )}
          <ReminderLine rdv={rdv} patients={patients} />
        </div>
        <div className="grid gap-2">
          {video && <Button asChild variant="outline"><a href={video} target="_blank" rel="noopener noreferrer"><Video /> Ouvrir la vidéo</a></Button>}
          {!estAnnule && proposerPatients(rdv, patients).map((patient) => (
            <Button key={patient.id} variant="outline" className="h-auto min-h-11 justify-start whitespace-normal text-balance text-left" onClick={puis(() => onLinkPatient(rdv, patient))}>
              <UserCheck />
              {`C'est ${getPatientDisplayName(patient)}${patient.birthDate ? `, ${patient.gender === 'female' ? 'née' : 'né'} le ${patient.birthDate.slice(0, 10).split('-').reverse().join('/')}` : ''} ?`}
            </Button>
          ))}
          {peutArriver(rdv) && (
            <Button variant={canConsult && attend ? 'outline' : 'default'} onClick={puis(onArrival)}>
              <Armchair /> {attend ? 'Pas encore arrivé' : 'Patient arrivé'}
            </Button>
          )}
          {rdv.patient_id && canConsult && !estAnnule && (
            <Button asChild variant={peutArriver(rdv) && !attend ? 'outline' : 'default'}>
              <Link to={createPageUrl(`Patients?patient=${rdv.patient_id}&action=consultation&rdv=${rdv.id}`)}><Stethoscope /> Commencer la consultation</Link>
            </Button>
          )}
          {peutPreparer && (
            <Button asChild variant={preparee || (peutArriver(rdv) && !attend) ? 'outline' : 'default'}>
              <Link to={createPageUrl(`Patients?patient=${rdv.patient_id}&action=consultation&rdv=${rdv.id}`)}><Stethoscope /> {preparee ? 'Corriger la consultation' : 'Préparer la consultation'}</Link>
            </Button>
          )}
          {rdv.patient_id && canCare && !estAnnule && (
            <Button asChild variant={peutArriver(rdv) && !attend ? 'outline' : 'default'}>
              <Link to={createPageUrl(`Patients?patient=${rdv.patient_id}&tab=soins`)}><Bandage /> Noter un soin</Link>
            </Button>
          )}
          {rdv.patient_id && canBill && !estAnnule && !estSoin && rdv.date <= format(new Date(), 'yyyy-MM-dd') && (
            <Button asChild variant={(peutArriver(rdv) && !attend) || peutPreparer ? 'outline' : 'default'}>
              <Link to={createPageUrl(`Patients?patient=${rdv.patient_id}&action=attestation`)} state={{ billFor: rdv.medecin_assigne }}><CreditCard /> Attestation</Link>
            </Button>
          )}
          {rdv.patient_id && (
            <Button asChild variant="outline">
              <Link to={createPageUrl(`Patients?patient=${rdv.patient_id}`)}><FolderOpen /> Ouvrir le dossier</Link>
            </Button>
          )}
          {estExterne ? !estAnnule && (
            <Button variant="outline" onClick={puis(onEdit)}><Pencil /> {rdv.patient_id ? 'Modifier' : 'Choisir le dossier'}</Button>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={puis(onEdit)}><Pencil /> Modifier</Button>
              {estAnnule
                ? <Button variant="outline" onClick={puis(onRestore)}><RotateCcw /> Rétablir</Button>
                : <Button variant="outline" onClick={puis(onStartMove)}><Move /> Déplacer</Button>}
            </div>
          )}
          {!estAnnule && !estExterne && (
            <Button variant="ghost" className="text-red-700" onClick={puis(onCancel)}><CalendarX /> Annuler le rendez-vous</Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
