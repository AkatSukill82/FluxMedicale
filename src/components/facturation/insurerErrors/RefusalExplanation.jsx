import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { createPageUrl } from '@/utils';

/** La liste officielle est lourde : elle n'est chargée que si un refus s'affiche. */
export function useInsurerErrors() {
  const [state, setState] = useState({ lib: null, failed: false });
  useEffect(() => {
    let active = true;
    import('./index.js').then(
      (lib) => active && setState({ lib, failed: false }),
      () => active && setState({ lib: null, failed: true }),
    );
    return () => { active = false; };
  }, []);
  return state;
}

/** Où corriger dans l'app : le nom de l'endroit, et le lien quand il existe. */
const PLACES = {
  attestation: { label: 'cette attestation, bouton « Modifier »' },
  patient: { label: 'dossier du patient, onglet Identité', path: (patientId) => patientId && `Patients?patient=${patientId}&tab=admin` },
  date: { label: 'dossier du patient, onglet Historique, Factures', path: (patientId) => patientId && `Patients?patient=${patientId}&tab=history` },
  profil: { label: 'Réglages, onglet Mon profil', path: () => 'ProfilMedecin?onglet=profil' },
  compte: { label: 'Réglages, onglet Facturation', path: () => 'ProfilMedecin?onglet=facturation' },
};

/** Un code expliqué. Notre texte d'abord ; le libellé officiel à part, tel quel. */
export function ErrorEntry({ entry, patientId, hideTitle = false }) {
  const place = PLACES[entry.ou];
  const path = place?.path?.(patientId);
  return (
    <div className="space-y-1.5 break-words">
      {!hideTitle && <h3 className="font-semibold">{entry.titre}</h3>}
      <p>{entry.pourquoi}</p>
      <p><span className="font-medium">À faire : </span>{entry.quoiFaire}</p>
      <p className="text-sm text-muted-foreground">
        {entry.consequence} Qui : {entry.qui.toLowerCase()}.
        {place && <> Où : {path ? <Link className="font-medium text-foreground underline" to={createPageUrl(path)}>{place.label}</Link> : place.label}.</>}
      </p>
      {entry.official ? (
        // Sans texte écrit à la main, le libellé officiel reste ouvert : c'est lui qui fait foi.
        <details className="text-sm" open={!entry.written}>
          <summary className="cursor-pointer py-1.5 text-muted-foreground">Code {entry.code}, libellé officiel</summary>
          <div className="space-y-1 rounded-2xl bg-secondary px-4 py-2.5">
            <p lang="fr" translate="no">{entry.official.fr}</p>
            {entry.official.nl && <p className="text-muted-foreground" lang="nl" translate="no">{entry.official.nl}</p>}
            {entry.official.note && <p className="text-muted-foreground">Remarque : {entry.official.note}</p>}
            {entry.replacedBy?.length > 0 && <p>Remplacé par : {entry.replacedBy.join(', ')}</p>}
            {entry.sameAs?.length > 0 && <p className="text-muted-foreground">Même explication : {entry.sameAs.slice(0, 12).join(', ')}{entry.sameAs.length > 12 && '...'}</p>}
            {entry.source && <p className="text-muted-foreground">Source : <a className="underline" href={entry.source.url} target="_blank" rel="noreferrer">{entry.source.label}</a></p>}
          </div>
        </details>
      ) : (
        <p className="text-sm text-muted-foreground">Code {entry.code}</p>
      )}
    </div>
  );
}

export function RefusalSource({ source }) {
  return (
    <p className="text-sm text-muted-foreground">
      <a className="underline" href={source.url} target="_blank" rel="noreferrer">Liste officielle de l&apos;INAMI</a>, mise à jour {source.update} du {source.published}. Explications rédigées par FluxMed.
    </p>
  );
}

/**
 * Pourquoi une attestation ou un envoi est refusé, et quoi faire.
 *
 * @param {string} [code]     code noté sur l'attestation
 * @param {string} [message]  texte reçu, toujours montré tel quel
 * @param {boolean} [isInternal]  message de l'app elle-même : pas de conseil d'appeler la mutuelle
 */
export default function RefusalExplanation({ code, message, patientId, isInternal = false, withSource = false }) {
  const { lib, failed } = useInsurerErrors();
  if (failed) {
    return (
      <div className="space-y-1.5 break-words">
        <p>L&apos;explication n&apos;a pas pu être chargée. Rechargez la page.</p>
        <p className="whitespace-pre-line text-sm">{[code && `Code ${code}`, message].filter(Boolean).join('\n')}</p>
      </div>
    );
  }
  if (!lib) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Recherche de l&apos;explication</p>;

  const refusal = lib.explainRefusal(code, message);
  if (refusal.entries.length === 0) {
    return (
      <div className="space-y-1.5 break-words">
        {refusal.message && <p className="whitespace-pre-line">{refusal.message}</p>}
        {!isInternal && (
          <p className="text-muted-foreground">
            {refusal.message ? "Aucun code d'erreur reconnu avec certitude dans ce message." : "Aucune raison n'est notée."} Regardez
            le décompte de la mutuelle, ou appelez-la avec le numéro de la facture.
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {refusal.entries.map((entry) => <ErrorEntry key={entry.code} entry={entry} patientId={patientId} />)}
      {refusal.message && (
        <details className="text-sm">
          <summary className="cursor-pointer py-1.5 text-muted-foreground">Message reçu</summary>
          <p className="whitespace-pre-line break-words rounded-2xl bg-secondary px-4 py-2.5">{refusal.message}</p>
        </details>
      )}
      {withSource && <RefusalSource source={lib.SOURCE} />}
    </div>
  );
}
