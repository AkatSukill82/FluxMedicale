import React from 'react';
import { Cadre, TitrePage } from '../elements';
import { EDITEUR } from '../editeur';

const IDENTITE = [
  ['Dénomination', 'denomination'], ['Forme juridique', 'formeJuridique'], ['Siège', 'siege'],
  ['Numéro d\'entreprise', 'numeroEntreprise'], ['Numéro de TVA', 'numeroTva'], ['E-mail', 'email'],
  ['Téléphone', 'telephone'], ['Responsable du contenu', 'responsable'],
];
const HEBERGEMENT = [['Hébergeur du site', 'hebergeurSite'], ['Hébergeur de l\'application', 'hebergeurApplication']];

function Fiche({ lignes }) {
  return (
    <dl className="mt-5 border-t border-border">
      {lignes.map(([label, key]) => (
        <div key={key} className="grid gap-x-8 border-b border-border py-3 sm:grid-cols-[16rem_1fr]">
          <dt className="font-bold">{label}</dt>
          <dd className={EDITEUR[key] ? '' : 'text-yellow-700'}>{EDITEUR[key] || 'À compléter par l\'éditeur'}</dd>
        </div>
      ))}
    </dl>
  );
}

const Titre = ({ children }) => <h2 className="text-2xl font-black">{children}</h2>;

export default function MentionsLegales() {
  return (
    <>
      <TitrePage>Mentions légales</TitrePage>
      <Cadre className="space-y-12 pb-24 text-lg leading-relaxed">
        <section className="max-w-3xl"><Titre>Éditeur du site</Titre><Fiche lignes={IDENTITE} /></section>
        <section className="max-w-3xl"><Titre>Hébergement</Titre><Fiche lignes={HEBERGEMENT} /></section>
        <section className="max-w-3xl">
          <Titre>État du produit</Titre>
          <p className="mt-4">
            FluxMed est en développement. Il n&apos;est pas enregistré auprès de la plateforme eHealth et n&apos;est
            relié ni à Recip-e, ni à MyCareNet, ni à eHealthBox. Il ne porte pas de marquage CE de dispositif
            médical. Il ne doit pas servir à établir un diagnostic ni à choisir un traitement.
          </p>
        </section>
        <section className="max-w-3xl">
          <Titre>Contenu du site</Titre>
          <p className="mt-4">
            Ce site s&apos;adresse aux professionnels de la santé et ne donne pas de conseil médical. En cas
            d&apos;urgence en Belgique, appelez le 112. Rien n&apos;est vendu sur ce site.
          </p>
          <p className="mt-4">
            Les noms INAMI, eHealth, Recip-e, MyCareNet, Google et itsme appartiennent à leurs titulaires. Les
            citer ne signifie pas qu&apos;ils soutiennent ce produit.
          </p>
        </section>
      </Cadre>
    </>
  );
}
