import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { format, isToday } from 'date-fns';
import { dateLocale, fullHour, SHORT_DAY } from '@/i18n/dateLocale';
import { glide } from '@/lib/motion';
import { cn } from '@/lib/utils';
import AgendaEvent from './AgendaEvent';
import { dureeRdv, getRdvPatientName, heureEnMinutes, intervalleCreneau, minutesEnHeure, nomsDesLieux, placerRdv } from './agendaUtils';

// Plage affichée par défaut ; élargie si un rendez-vous affiché en sort.
const PREMIERE_HEURE = 8;
const DERNIERE_HEURE = 19;
/** Un clic ou un déplacement se cale sur le quart d'heure. */
const PAS = 15;

/** Minutes depuis minuit, à jour toutes les 30 secondes. */
const useMaintenant = () => {
  const lire = () => heureEnMinutes(format(new Date(), 'HH:mm'));
  const [minutes, setMinutes] = useState(lire);
  useEffect(() => {
    const timer = setInterval(() => setMinutes(lire()), 30000);
    return () => clearInterval(timer);
  }, []);
  return minutes;
};

/**
 * Agenda à l'échelle du temps : la hauteur d'un rendez-vous est sa durée.
 *
 * @param {Date[]} jours               colonnes à afficher
 * @param {object|null} enDeplacement  rendez-vous qui attend sa nouvelle heure (au doigt)
 * @param {Record<string, object>} questionnaires  questionnaire du jour, par patient
 * @param {Record<string, string>} origines  nom de chaque agenda externe, par lien
 * @param {{ id: string, nom: string }[]} [lieux]  salles et appareils du cabinet
 * @param {(date: string, heure: string) => void} onPick       plage libre touchée
 * @param {(rdv: object, date: string, heure: string) => void} onMove  rendez-vous déposé
 */
export default function AgendaGrid({
  jours, rendezVous, patients, slots, enDeplacement, onPick, onMove, onSelectDay, onEdit, onCancel, onRestore, onArrival, onStartMove, canConsult, canBill, canCare, preparees, praticiens = [],
  questionnaires, onQuestionnaire, origines, onLinkPatient, lieux = [], onCancelNext,
}) {
  const maintenant = useMaintenant();
  const defilement = useRef(null);
  const glisse = useRef(null); // { rdv, decalage } : ce que la souris tient
  const [apercu, setApercu] = useState(null); // { date, minutes }

  const parJour = useMemo(() => new Map(jours.map((jour) => {
    const date = format(jour, 'yyyy-MM-dd');
    return [date, placerRdv(rendezVous.filter((rdv) => rdv.date === date))];
  })), [jours, rendezVous]);

  const places = [...parJour.values()].flat();
  const premiere = Math.min(PREMIERE_HEURE, ...places.map(({ debut }) => Math.floor(debut / 60)));
  const derniere = Math.max(DERNIERE_HEURE, ...places.map(({ fin }) => Math.min(24, Math.ceil(fin / 60))));
  const heures = Array.from({ length: derniere - premiere }, (_, i) => premiere + i);
  const debutGrille = premiere * 60;
  const etendue = heures.length * 60;
  const position = (minutes) => `${((minutes - debutGrille) / etendue) * 100}%`;
  const hauteur = (minutes) => `${(minutes / etendue) * 100}%`;

  const blocages = useMemo(
    () => (slots || []).filter((slot) => slot.type === 'Bloque').map(intervalleCreneau).filter(Boolean),
    [slots],
  );

  // À l'ouverture : l'heure actuelle, ou le premier rendez-vous.
  const cle = jours.map((jour) => format(jour, 'yyyyMMdd')).join();
  const repere = jours.some(isToday) ? maintenant - 60 : Math.min(...places.map(({ debut }) => debut)) - 30;
  useEffect(() => {
    const zone = defilement.current;
    if (zone && Number.isFinite(repere)) zone.scrollTop = Math.max(0, ((repere - debutGrille) / etendue) * zone.scrollHeight);
  // Seulement quand on change de jours : la grille ne doit pas bouger sous le doigt.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle]);

  // Les jours suivants arrivent de la droite, les précédents de la gauche. Les heures ne bougent pas.
  const colonnesRef = useRef(null);
  const affiche = useRef(cle);
  useLayoutEffect(() => {
    const [avant, apres] = [affiche.current, cle].map((jours) => jours.split(','));
    affiche.current = cle;
    if (avant[0] === apres[0] || avant.length !== apres.length) return;
    colonnesRef.current?.querySelectorAll('[data-glisse]').forEach((colonne) => glide(colonne, { x: apres[0] > avant[0] ? 56 : -56, fade: true, duration: 240 }));
  }, [cle]);

  const minutesSous = (event, decalage = 0) => {
    const { top, height } = event.currentTarget.getBoundingClientRect();
    const minutes = debutGrille + ((event.clientY - top) / height) * etendue - decalage;
    const calees = (decalage ? Math.round : Math.floor)(minutes / PAS) * PAS;
    return Math.min(Math.max(calees, debutGrille), debutGrille + etendue - PAS);
  };
  const montrer = (date, minutes) => setApercu((a) => (a?.date === date && a.minutes === minutes ? a : { date, minutes }));
  const effacer = () => setApercu(null);

  const commencerGlisse = (event, rdv) => {
    const { top, height } = event.currentTarget.getBoundingClientRect();
    glisse.current = { rdv, decalage: ((event.clientY - top) / height) * dureeRdv(rdv) };
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', ''); // Firefox n'accepte pas un glisser sans contenu
  };

  const colonnes = `3.25rem repeat(${jours.length}, minmax(0, 1fr))`;

  return (
    <div ref={defilement} className="h-full overflow-auto [--heure:4.25rem] [@media(pointer:coarse)]:[--heure:8.5rem]">
      {/* Au doigt, un rendez-vous d'un quart d'heure doit pouvoir se toucher : les heures sont plus hautes. */}
      <div ref={colonnesRef} className="flex min-h-full flex-col overflow-x-clip">
        {jours.length > 1 && (
          <div className="sticky top-0 z-20 grid bg-card pb-2" style={{ gridTemplateColumns: colonnes }}>
            <span />
            {jours.map((jour) => (
              <button
                key={jour.toISOString()} type="button" data-glisse="" onClick={() => onSelectDay(jour)}
                aria-label={`Voir le ${format(jour, 'EEEE d MMMM', { locale: dateLocale })}`}
                className="mx-auto flex items-center gap-1.5 rounded-full px-2 text-muted-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {format(jour, SHORT_DAY, { locale: dateLocale })}
                <span className={cn('tabular grid h-8 min-w-8 place-items-center rounded-full px-1 text-lg font-semibold text-foreground', isToday(jour) && 'bg-blush')}>
                  {format(jour, 'd')}
                </span>
              </button>
            ))}
          </div>
        )}

        <div className="grid flex-1" style={{ gridTemplateColumns: colonnes, minHeight: `calc(${heures.length} * var(--heure))` }}>
          <div className="flex flex-col">
            {heures.map((heure) => (
              <div key={heure} className="tabular flex-1 border-t border-border pr-2 pt-0.5 text-right text-xs text-muted-foreground">{fullHour(heure)}</div>
            ))}
          </div>

          {jours.map((jour) => {
            const date = format(jour, 'yyyy-MM-dd');
            const debutJour = new Date(jour.getFullYear(), jour.getMonth(), jour.getDate());
            const absences = blocages
              .map(({ debut, fin }) => ({
                debut: Math.max(debutGrille, (debut - debutJour) / 60000),
                fin: Math.min(debutGrille + etendue, (fin - debutJour) / 60000),
              }))
              .filter(({ debut, fin }) => fin > debut);
            const montre = apercu?.date === date ? apercu.minutes : null;
            const duree = glisse.current || enDeplacement ? dureeRdv(glisse.current?.rdv || enDeplacement) : PAS;

            return (
              <div
                key={date} data-jour={date} data-glisse=""
                className={cn('relative cursor-pointer border-l border-border', enDeplacement && 'bg-blush-soft')}
                onClick={(event) => {
                  effacer();
                  if (enDeplacement) onMove(enDeplacement, date, minutesEnHeure(minutesSous(event)));
                  else onPick(date, minutesEnHeure(minutesSous(event)));
                }}
                onPointerMove={(event) => event.pointerType === 'mouse' && montrer(date, minutesSous(event))}
                onPointerLeave={effacer}
                onDragOver={(event) => {
                  if (!glisse.current) return;
                  event.preventDefault();
                  montrer(date, minutesSous(event, glisse.current.decalage));
                }}
                onDrop={(event) => {
                  if (!glisse.current) return;
                  event.preventDefault();
                  const { rdv, decalage } = glisse.current;
                  glisse.current = null;
                  effacer();
                  onMove(rdv, date, minutesEnHeure(minutesSous(event, decalage)));
                }}
              >
                <div aria-hidden="true" className="absolute inset-0 flex flex-col">
                  {heures.map((heure) => <div key={heure} className="flex-1 border-t border-border" />)}
                </div>

                {absences.map(({ debut, fin }) => (
                  <div
                    key={`${debut}-${fin}`} className="absolute inset-x-0 overflow-hidden bg-slate-200/70 px-2 pt-1 text-xs text-muted-foreground"
                    style={{ top: position(debut), height: hauteur(fin - debut) }}
                  >Absent</div>
                ))}

                {montre !== null && (
                  <div
                    aria-hidden="true" className="tabular pointer-events-none absolute inset-x-0.5 z-10 rounded-md bg-primary/10 px-2 text-xs font-medium leading-[1.15rem] text-primary"
                    style={{ top: position(montre), height: hauteur(duree), minHeight: '1.15rem' }}
                  >{minutesEnHeure(montre)}</div>
                )}

                {parJour.get(date).map(({ rdv, debut, fin, colonne, nbColonnes }) => (
                  <div
                    key={rdv.id} onClick={(event) => event.stopPropagation()} onPointerMove={(event) => { event.stopPropagation(); effacer(); }}
                    className={cn('absolute cursor-default p-px', enDeplacement && 'pointer-events-none', enDeplacement?.id === rdv.id && 'opacity-50')}
                    style={{
                      top: position(debut), height: hauteur(fin - debut), minHeight: '1.35rem',
                      left: `${(colonne / nbColonnes) * 100}%`, width: `${100 / nbColonnes}%`,
                    }}
                  >
                    <AgendaEvent
                      rdv={rdv} nom={getRdvPatientName(rdv, patients)} patients={patients} court={fin - debut < 30} detaille={jours.length === 1}
                      canConsult={canConsult} canBill={canBill} canCare={canCare} canPrepare={!!preparees} preparee={preparees?.[rdv.id]} praticien={praticiens.find(({ email }) => email === rdv.medecin_assigne)?.full_name} lieux={nomsDesLieux(rdv, lieux)} onEdit={onEdit} onCancel={onCancel} onCancelNext={onCancelNext} onRestore={onRestore} onArrival={onArrival} onStartMove={onStartMove}
                      questionnaire={isToday(jour) ? questionnaires[rdv.patient_id] : undefined} onQuestionnaire={onQuestionnaire}
                      origine={origines[rdv.agenda_lien_id]} onLinkPatient={onLinkPatient}
                      onDragStart={commencerGlisse} onDragEnd={() => { glisse.current = null; effacer(); }}
                    />
                  </div>
                ))}

                {isToday(jour) && maintenant >= debutGrille && maintenant <= debutGrille + etendue && (
                  <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-blush-deep" style={{ top: position(maintenant) }}>
                    <span className="absolute -left-1 -top-[0.2rem] h-2 w-2 rounded-full bg-blush-deep" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
