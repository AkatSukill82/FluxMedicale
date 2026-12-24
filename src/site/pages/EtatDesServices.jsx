import React from 'react';
import { CircleCheck, CircleDashed, CircleOff } from 'lucide-react';
import { INTEGRATIONS, STATUS } from '@/lib/integrationStatus';
import { Cadre, TitrePage } from '../elements';

/** Fonctions propres au site : elles ne passent par aucun service extérieur. */
const HORS_REGISTRE = [{
  key: 'eid', nom: 'Carte eID', role: 'lecture de l\'identité', status: STATUS.PARTIAL,
  detail: 'Sur un ordinateur Windows, avec un lecteur et un petit programme de FluxMed, ou avec le logiciel Web eID, qui ne donne pas l\'adresse. La lecture ne marche pas sur tablette. Essayée avec une seule vraie carte pour l\'instant.',
}];

/** Ce que la situation change pour le cabinet, dit à un visiteur et non au médecin devant l'écran. */
const PRECISIONS = {
  recipE: 'FluxMed n\'envoie aucune ordonnance électronique. Au cabinet, elle est obligatoire, sauf exceptions : il faut encore la faire dans PARIS ou dans un logiciel enregistré.',
  ehealthBox: 'Aucun message ne part ni n\'arrive par eHealthBox. La messagerie de FluxMed reste entre membres du cabinet.',
  medex: 'Le certificat s\'imprime, sans envoi électronique. Pour une incapacité de plus de 14 jours, un généraliste doit l\'envoyer à la mutualité par Mult-eMediatt, dans un autre logiciel.',
  myCareNet: 'Les factures ne partent pas vers les mutualités et l\'assurabilité n\'est pas vérifiée. La facturation électronique est obligatoire depuis le 1er septembre 2025 : il faut encore un logiciel agréé.',
  chapterIV: 'La demande d\'accord se prépare dans FluxMed, mais n\'arrive pas au médecin-conseil.',
  consultRN: 'L\'identité vient de la carte eID ou de la saisie, pas du Registre national.',
  idSupport: 'La validité de la carte n\'est pas contrôlée auprès du service officiel.',
  hub: 'Aucun document n\'est lu ni publié sur les réseaux de santé régionaux.',
  smp: 'Le traitement affiché est celui encodé au cabinet.',
  vidis: 'Le schéma de médication reste au cabinet : rien n\'est lu ni écrit dans VIDIS.',
  mediPrima: 'La prise en charge par un CPAS se vérifie en dehors de FluxMed.',
  dmg: 'Le dossier médical global n\'est pas déclaré à la mutualité.',
  vaccinnet: 'Les vaccins sont suivis au cabinet, sans déclaration au registre régional.',
  ehealthConsent: 'Le consentement et les liens thérapeutiques ne sont pas lus sur la plateforme eHealth.',
  itsme: 'itsme ne sert ni à se connecter ni à signer dans FluxMed.',
  sam: 'La recherche interroge la base officielle quand elle répond. Sinon, une petite liste interne prend le relais et l\'écran le signale.',
  googleCalendar: 'Éteint par défaut. Une fois activé par le cabinet, seules la date et l\'heure partent, sans nom ni motif.',
};

const services = [
  ...HORS_REGISTRE,
  ...Object.entries(INTEGRATIONS).map(([key, { label, status, impact }]) => {
    const [nom, role] = label.split(' — ');
    return { key, nom, role, status, detail: PRECISIONS[key] || impact };
  }),
];

const GROUPES = [
  { status: STATUS.LIVE, titre: 'Relié', Icone: CircleCheck, couleur: 'text-green-600' },
  { status: STATUS.PARTIAL, titre: 'Relié en partie', Icone: CircleDashed, couleur: 'text-yellow-700' },
  { status: STATUS.SIMULATED, titre: 'Pas encore relié', Icone: CircleOff, couleur: 'text-red-600' },
];

export default function EtatDesServices() {
  return (
    <>
      <TitrePage intro="Un logiciel médical dépend de services belges officiels. Voici où nous en sommes, d'après le registre que l'application utilise elle-même pour prévenir le médecin à l'écran.">
        Ce qui est relié, et ce qui ne l&apos;est pas
      </TitrePage>
      <Cadre className="space-y-14 pb-24">
        {GROUPES.map(({ status, titre, Icone, couleur }) => (
          <section key={status}>
            <h2 className="flex items-center gap-3 text-2xl font-black sm:text-3xl">
              <Icone className={`h-8 w-8 shrink-0 ${couleur}`} aria-hidden="true" />{titre}
            </h2>
            <dl className="mt-5 border-t-2 border-border">
              {services.filter((s) => s.status === status).map(({ key, nom, role, detail }) => (
                <div key={key} className="grid gap-x-10 gap-y-1 border-b border-border py-5 md:grid-cols-[19rem_1fr]">
                  <dt className="text-lg font-extrabold">
                    {nom}
                    {role && <span className="block text-base font-semibold text-muted-foreground">{role.charAt(0).toUpperCase() + role.slice(1)}</span>}
                  </dt>
                  <dd className="max-w-[62ch] text-lg leading-relaxed">{detail}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <p className="max-w-[68ch] text-lg leading-relaxed text-muted-foreground">
          Citer ces services ne signifie pas que les organismes qui les gèrent soutiennent FluxMed.
        </p>
      </Cadre>
    </>
  );
}
