import React from 'react';
import { format, parseISO } from 'date-fns';
import { ExternalLink } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatCents } from '@/lib/money';
import { ageInDays, MAX_AGE_DAYS } from './samBase';

const day = (date) => format(parseISO(date), 'dd/MM/yyyy');

/** Date de la liste officielle, toujours visible : un prix ou une rupture ne vaut que pour ce jour-là. */
export function SamDate({ base }) {
  if (!base) return null;
  const age = ageInDays(base.date);
  return age > MAX_AGE_DAYS ? (
    <p role="status" className="text-sm text-orange-800">
      Liste officielle SAM du {day(base.date)}, pas mise à jour depuis {age} jours. Vérifiez les prix et les ruptures.
    </p>
  ) : <p className="text-xs text-muted-foreground">Liste officielle SAM du {day(base.date)}</p>;
}

/** Ce qu'il faut savoir avant de choisir cette boîte. */
export function DrugFlags({ med }) {
  if (!med.shortage && !med.chapter_iv?.required && !med.is_hospital && !med.end_of_sale) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1.5">
      {med.shortage && <Badge className="bg-red-100 text-red-800">En rupture</Badge>}
      {med.chapter_iv?.required && <Badge className="bg-purple-100 text-purple-800">Chapitre IV</Badge>}
      {med.is_hospital && <Badge className="bg-orange-100 text-orange-800">Usage hospitalier</Badge>}
      {med.end_of_sale && <Badge className="bg-orange-100 text-orange-800">Vendu jusqu&apos;au {day(med.end_of_sale)}</Badge>}
    </span>
  );
}

export function ShortageText({ shortage }) {
  return (
    <>
      {shortage.until ? <>En rupture, retour annoncé le {day(shortage.until)}.</> : 'En rupture, sans date de retour.'}
      {shortage.advice && <span translate="no"> {shortage.advice}.</span>}
    </>
  );
}

const Fact = ({ label, children }) => (children ? (
  <div className="min-w-0">
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="break-words">{children}</dd>
  </div>
) : null);

/** Tout ce que SAM dit d'une boîte. */
export default function DrugFacts({ med }) {
  const { reimbursement: terms, chapter_iv: chapter4 } = med;
  return (
    <div className="space-y-3 text-sm">
      {med.shortage && <p className="text-red-800"><ShortageText shortage={med.shortage} /></p>}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
        <Fact label="Substance"><span translate="no">{med.substance_name}</span></Fact>
        <Fact label="Forme"><span translate="no">{med.form}</span></Fact>
        <Fact label="Firme"><span translate="no">{med.manufacturer}</span></Fact>
        <Fact label="Prix public">{Number.isFinite(med.public_price) ? formatCents(med.public_price) : 'Non publié'}</Fact>
        <Fact label="Part du patient">
          {!terms ? 'Pas de remboursement'
            : terms.varies ? 'Selon le paragraphe du Chapitre IV'
              : <>{formatCents(terms.patient_share)}, ou {formatCents(terms.patient_share_bim)} avec BIM</>}
        </Fact>
        <Fact label="Remboursement">{terms && !terms.varies && <>Catégorie {terms.category}, chapitre {terms.chapter}</>}</Fact>
        <Fact label="Contraception des jeunes femmes">{Number.isFinite(med.contraception_share) && <>{formatCents(med.contraception_share)} pour la patiente</>}</Fact>
        <Fact label="Code CNK"><span className="tabular-nums">{med.cnk}</span></Fact>
        <Fact label="Code ATC">{med.atc_code}</Fact>
      </dl>
      {chapter4 && (
        <div>
          <p className="font-medium">
            {chapter4.required ? "Chapitre IV : remboursé seulement avec l'accord de la mutuelle" : 'Mieux remboursé avec un accord Chapitre IV'}
          </p>
          <ul className="mt-1 max-h-40 list-disc space-y-1 overflow-y-auto pl-5 text-muted-foreground">
            {chapter4.paragraphs.map(({ code, title }) => <li key={code} translate="no">§ {code}{title && ` : ${title}`}</li>)}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {med.links.cbip && (
          <Button variant="outline" size="sm" asChild>
            <a href={med.links.cbip} target="_blank" rel="noopener noreferrer"><ExternalLink /> Fiche du CBIP</a>
          </Button>
        )}
        {med.links.leaflet && (
          <Button variant="outline" size="sm" asChild>
            <a href={med.links.leaflet} target="_blank" rel="noopener noreferrer"><ExternalLink /> Notice et RCP</a>
          </Button>
        )}
      </div>
    </div>
  );
}
