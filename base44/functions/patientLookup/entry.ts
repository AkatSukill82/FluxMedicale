import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { readBody } from '../../shared/input.ts';
import { isMember } from '../../shared/practice.ts';

/**
 * Recherche d'un patient par NISS, côté serveur.
 *
 * Le client faisait auparavant `Patient.list()` puis filtrait en mémoire. Comme
 * `list()` est paginé, la recherche ne portait que sur la première page : passé
 * quelques centaines de patients, la lecture eID ne retrouvait plus un patient
 * pourtant présent et en créait un doublon. Le défaut est silencieux et
 * s'aggrave à mesure que la patientèle grandit.
 *
 * La requête s'exécute avec l'identité de l'appelant (et non en service role) :
 * la RLS de Patient continue de s'appliquer.
 */

const PAGE_SIZE = 500;
const MAX_PAGES = 40; // plafond de sécurité : 20 000 patients

/** Ne garde que les chiffres : le NISS circule en 85.01.15-123.45 ou brut. */
function normalizeNiss(value: string): string {
  return String(value || '').replace(/\D/g, '');
}

/** Contrôle de validité du NISS belge (modulo 97, avec bascule après 2000). */
function isValidNiss(niss: string): boolean {
  if (!/^\d{11}$/.test(niss)) return false;
  const base = Number(niss.slice(0, 9));
  const check = Number(niss.slice(9, 11));
  return (97 - (base % 97)) === check
    || (97 - ((2_000_000_000 + base) % 97)) === check;
}

function matchesNiss(patient: Record<string, any>, niss: string): boolean {
  return (patient.identifier || []).some(
    (id: Record<string, string>) =>
      /ssin/i.test(id?.system || '') && normalizeNiss(id.value) === niss,
  );
}

/**
 * Vue minimale : la fiche complète n'a pas à transiter pour une recherche.
 * Se limite à ce dont l'appelant a besoin — ouvrir le dossier, ou départager
 * des doublons dans DuplicateResolutionDialog.
 */
function summarize(patient: Record<string, any>) {
  return {
    id: patient.id,
    name: patient.name,
    birthDate: patient.birthDate,
    gender: patient.gender,
    identifier: patient.identifier,
    created_date: patient.created_date,
  };
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await sessionUser(base44);
    if (!user) {
      return Response.json({ error: 'Non autorisé' }, { status: 401 });
    }

    const { action, niss, numbers } = await readBody(req, 50_000);

    // Parmi ces numéros, ceux de patients du cabinet qui refusent le partage. Un second dossier
    // ouvert par un collègue doit rester privé aussi. Rien d'autre n'est dit de ces patients.
    if (action === 'sharing_refusals') {
      if (!isDoctor(user)) return Response.json({ error: 'Action réservée aux médecins' }, { status: 403 });
      const wanted = (Array.isArray(numbers) ? numbers.slice(0, 500) : []).map(normalizeNiss).filter(isValidNiss);
      if (!isMember(user) || wanted.length === 0) return Response.json({ refused: [] });
      const db = base44.asServiceRole.entities;
      const colleagues = await db.User.filter({ cabinet_id: user.cabinet_id, cabinet_membre: 'oui' }, 'email', 200);
      const ids = colleagues.map((u: { id: string }) => u.id);
      const written = wanted.flatMap((n) => [n, `${n.slice(0, 2)}.${n.slice(2, 4)}.${n.slice(4, 6)}-${n.slice(6, 9)}.${n.slice(9)}`]);
      const patients = await db.Patient.filter({
        $and: [{ cabinet_id: '' }, { $or: [{ created_by_id: { $in: ids } }, { partage_medecin_id: { $in: ids } }] }, { 'identifier.value': { $in: written } }],
      }, 'created_date', 1000);
      const refused = wanted.filter((n) => patients.some((p: Record<string, any>) => matchesNiss(p, n)));
      return Response.json({ refused });
    }

    if (action !== 'by_niss') {
      return Response.json({ error: 'Action non reconnue' }, { status: 400 });
    }

    const normalized = normalizeNiss(niss);
    if (!isValidNiss(normalized)) {
      return Response.json({ error: 'NISS invalide' }, { status: 400 });
    }

    // Chemin rapide : filtre indexé sur le champ imbriqué.
    try {
      const direct = await base44.entities.Patient.filter({
        'identifier.value': normalized,
      });
      const confirmed = (direct || []).filter((p) => matchesNiss(p, normalized));
      if (confirmed.length > 0) {
        return Response.json({
          matches: confirmed.map(summarize),
          total: confirmed.length,
          strategy: 'indexed',
        });
      }
    } catch {
      // La notation pointée n'est pas exploitable : on bascule sur le balayage.
    }

    // Repli : balayage paginé côté serveur. Le NISS peut être stocké formaté,
    // auquel cas l'égalité stricte du filtre indexé ne suffit pas.
    const matches: Array<Record<string, any>> = [];
    let scanned = 0;
    let truncated = false;

    for (let page = 0; page < MAX_PAGES; page += 1) {
      const batch = await base44.entities.Patient.list(
        'created_date',
        PAGE_SIZE,
        page * PAGE_SIZE,
      );
      if (!batch || batch.length === 0) break;

      scanned += batch.length;
      matches.push(...batch.filter((p) => matchesNiss(p, normalized)));

      if (batch.length < PAGE_SIZE) break;
      if (page === MAX_PAGES - 1) truncated = true;
    }

    return Response.json({
      matches: matches.map(summarize),
      total: matches.length,
      strategy: 'scan',
      scanned,
      // Signale au client que la recherche n'a PAS été exhaustive : ne jamais
      // conclure « patient inexistant » et créer un doublon sur cette base.
      truncated,
    });
  } catch (error) {
    return serverError('patientLookup', error);
  }
}
