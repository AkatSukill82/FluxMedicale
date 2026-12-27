import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { forbidden, isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { asId, asText, readBody } from '../../shared/input.ts';
import { practiceStamp } from '../../shared/practice.ts';

// MyCareNet Chapter IV - Demandes d'autorisation préalable
// Documentation: https://www.mycarenet.be
//
// SIMULÉ : rien n'est transmis au médecin-conseil (src/lib/integrationStatus.js).
// Aucune référence ni décision n'est inventée.

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await sessionUser(base44);
    
    if (!user) {
      return Response.json({ error: 'Non autorisé' }, { status: 401 });
    }

    if (!isDoctor(user)) return forbidden();

    const body = await readBody(req);
    const { action } = body;

    switch (action) {
      case 'check_existing_agreement': {
        // Vérifier si le patient a déjà un accord
        // En production: appel MyCareNet ConsultAgreement
        return Response.json({
          has_agreement: null,
          agreements: [],
          simulated: true,
          message: 'MyCareNet n\'est pas connecté : accord existant non vérifié'
        });
      }

      case 'submit_request': {
        // Soumettre une demande Chapitre IV
        const { medication, diagnosis, attachments } = body;
        const patient_id = asId(body.patient_id);
        const [patient_niss, paragraph, medication_cnk] = [asText(body.patient_niss, 20), asText(body.paragraph, 50), asText(medication?.cnk, 20)];

        // Validation
        if (!patient_id || !patient_niss || !medication_cnk || !paragraph || !diagnosis) {
          return Response.json({ 
            error: 'Données manquantes pour la demande' 
          }, { status: 400 });
        }

        const [patient] = await base44.entities.Patient.filter({ id: patient_id });
        if (!patient) return Response.json({ error: 'Patient introuvable' }, { status: 404 });

        // Créer la demande dans notre système
        const request = await base44.entities.ChapterIVRequest.create({
          patient_id,
          patient_niss,
          medication_cnk,
          medication_name: asText(medication.product_name, 300),
          paragraph,
          diagnosis_code: asText(diagnosis.code, 20),
          diagnosis_description: asText(diagnosis.description, 500),
          justification: asText(body.justification, 10_000),
          // Le numéro du médecin connecté, jamais celui envoyé par la page.
          prescriber_nihii: user.numero_inami,
          prescriber_email: user.email,
          duration_requested: Math.min(Math.max(Math.trunc(Number(body.duration_months)) || 12, 1), 120),
          status: 'PENDING',
          attachments: Array.isArray(attachments) ? attachments.slice(0, 20) : [],
          ...practiceStamp(user, patient),
        });

        // En production : envoi via MyCareNet AskAgreement, puis enregistrement de
        // la référence et du statut SUBMITTED renvoyés par le service.
        return Response.json({
          success: true,
          simulated: true,
          request_id: request.id,
          mycarenet_reference: null,
          status: 'PENDING',
          message: 'Demande enregistrée dans FluxMed. MyCareNet n\'est pas connecté : '
            + 'transmettez-la au médecin-conseil par la voie habituelle.'
        });
      }

      case 'check_status':
      case 'get_status': {
        // Obtenir le statut d'une demande
        const requests = await base44.entities.ChapterIVRequest.filter({ id: asId(body.request_id) });
        if (requests.length === 0) {
          return Response.json({ error: 'Demande non trouvée' }, { status: 404 });
        }

        return Response.json({
          request: requests[0],
          simulated: true,
          status_changed: false,
          new_status: requests[0].status
        });
      }

      case 'list_requests': {
        // Lister les demandes d'un patient
        const [patient_id, status_filter] = [asId(body.patient_id), asId(body.status_filter)];
        if (!patient_id) {
          return Response.json({ error: 'Patient requis' }, { status: 400 });
        }

        const filter: Record<string, unknown> = { patient_id };
        if (status_filter && status_filter !== 'all') {
          filter.status = status_filter;
        }

        const requests = await base44.entities.ChapterIVRequest.filter(filter, '-created_date', 50);

        return Response.json({
          requests,
          total: requests.length
        });
      }

      case 'cancel_request': {
        // Annuler une demande en attente
        const [request_id, reason] = [asId(body.request_id), asText(body.reason)];
        if (!request_id) {
          return Response.json({ error: 'Demande requise' }, { status: 400 });
        }
        
        await base44.entities.ChapterIVRequest.update(request_id, {
          status: 'CANCELLED',
          cancellation_reason: reason,
          cancelled_at: new Date().toISOString(),
          cancelled_by: user.email
        });

        return Response.json({ success: true });
      }

      default:
        return Response.json({ error: 'Action non reconnue' }, { status: 400 });
    }
  } catch (error) {
    return serverError('myCareNetChapter4', error);
  }
}
