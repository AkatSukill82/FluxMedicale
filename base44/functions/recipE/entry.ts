import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { forbidden, isDoctor, serverError, sessionUser } from '../../shared/auth.ts';
import { addDays, brusselsDate } from '../../shared/brussels.ts';
import { asId, asText, readBody } from '../../shared/input.ts';
import { practiceStamp } from '../../shared/practice.ts';

// Recip-e v4 - Prescription Électronique Belgique
//
// SIMULÉ : aucun échange avec le serveur Recip-e n'est câblé (voir
// src/lib/integrationStatus.js). La prescription est enregistrée dans FluxMed
// comme brouillon, sans RID ni code-barres : un numéro inventé imprimé sur une
// ordonnance serait refusé en pharmacie.
// Documentation: https://recip-e.be

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await sessionUser(base44);
    
    if (!user) {
      return Response.json({ error: 'Non autorisé' }, { status: 401 });
    }

    if (!isDoctor(user)) return forbidden('Seul un médecin peut prescrire');

    const body = await readBody(req);
    const { action } = body;

    switch (action) {
      case 'create_prescription': {
        // Créer et envoyer une prescription à Recip-e
        const { patient_niss, medications } = body;
        const patient_id = asId(body.patient_id);
        const days = Math.min(Math.max(Math.trunc(Number(body.validity_days)) || 3, 1), 365);

        if (!patient_id || !patient_niss || !Array.isArray(medications) || !medications.length || medications.length > 30) {
          return Response.json({ 
            error: 'Patient, NISS et médicaments requis' 
          }, { status: 400 });
        }

        const validity = {
          start_date: brusselsDate(),
          end_date: addDays(brusselsDate(), days),
          days,
        };

        const [patient] = await base44.entities.Patient.filter({ id: patient_id });
        if (!patient) return Response.json({ error: 'Patient introuvable' }, { status: 404 });

        // Enregistrer dans notre base
        const prescription = await base44.entities.Prescription.create({
          patient_id,
          medecin_email: user.email,
          dossier_medecin: patient.created_by,
          ...practiceStamp(user, patient),
          date_prescription: new Date().toISOString(),
          medicaments: medications.map((med: Record<string, any>) => ({
            nom_produit: asText(med?.product_name || med?.nom_produit, 300),
            ...(med?.cnk ? { cnk: asText(med.cnk, 20) } : {}),
            posologie: asText(med?.posology || med?.posologie) || 'Selon prescription',
            duree_traitement: asText(med?.duration || med?.duree_traitement, 200),
            quantite: Number(med?.quantity || med?.quantite) || 1,
            instructions: asText(med?.instructions, 2000)
          })),
          statut_recip_e: 'Brouillon',
          recip_e_validity_start: validity.start_date,
          recip_e_validity_end: validity.end_date,
          recip_e_response: JSON.stringify({
            status: 'NOT_SENT',
            simulated: true,
            created_at: new Date().toISOString(),
          })
        });

        // En production: envoi SOAP vers Recip-e
        // (y renseigner alors le RID et le statut 'Envoyé' renvoyés par le service).

        return Response.json({
          success: true,
          prescription_id: prescription.id,
          simulated: true,
          prescription,
          rid: null,
          barcode: null,
          validity,
          status: 'NOT_SENT',
          message: 'Prescription enregistrée. Recip-e n\'est pas connecté : remettez l\'ordonnance papier au patient.'
        });
      }

      case 'get_prescription': {
        // Récupérer une prescription par RID
        const rid = asId(body.rid);
        const prescriptions = rid ? await base44.entities.Prescription.filter({ recip_e_rid: rid }) : [];

        if (prescriptions.length === 0) {
          return Response.json({ 
            error: 'Prescription non trouvée' 
          }, { status: 404 });
        }

        return Response.json({
          prescription: prescriptions[0]
        });
      }

      case 'cancel_prescription': {
        // Annuler une prescription
        const [prescription_id, rid, reason] = [asId(body.prescription_id), asId(body.rid), asText(body.reason)];

        let prescription;
        if (prescription_id) {
          const prescriptions = await base44.entities.Prescription.filter({ 
            id: prescription_id 
          });
          prescription = prescriptions[0];
        } else if (rid) {
          const prescriptions = await base44.entities.Prescription.filter({ 
            recip_e_rid: rid 
          });
          prescription = prescriptions[0];
        }

        if (!prescription) {
          return Response.json({ 
            error: 'Prescription non trouvée' 
          }, { status: 404 });
        }

        // Vérifier si annulable
        if (prescription.statut_recip_e === 'Délivré') {
          return Response.json({ 
            error: 'Impossible d\'annuler une prescription déjà délivrée' 
          }, { status: 400 });
        }

        if (prescription.statut_recip_e === 'Annulé') {
          return Response.json({ 
            error: 'Prescription déjà annulée' 
          }, { status: 400 });
        }

        // En production: annulation via Recip-e SOAP
        // await cancelOnRecipE(prescription.recip_e_rid);

        await base44.entities.Prescription.update(prescription.id, {
          statut_recip_e: 'Annulé',
          recip_e_response: JSON.stringify({
            ...parseResponse(prescription),
            cancelled_at: new Date().toISOString(),
            cancellation_reason: reason,
            cancelled_by: user.email
          })
        });

        return Response.json({
          success: true,
          message: 'Prescription annulée avec succès',
          rid: prescription.recip_e_rid
        });
      }

      case 'get_history': {
        // Historique prescriptions d'un patient
        const patient_id = asId(body.patient_id);
        if (!patient_id) return Response.json({ error: 'Patient requis' }, { status: 400 });

        const prescriptions = await base44.entities.Prescription.filter(
          { patient_id },
          '-date_prescription',
          Math.min(Math.max(Number(body.limit) || 50, 1), 200)
        );

        // Enrichir avec statut Recip-e
        const enrichedPrescriptions = prescriptions.map(p => ({
          ...p,
          recip_e_status: parseRecipEStatus(p),
          can_cancel: canCancel(p),
          is_valid: isStillValid(p)
        }));

        return Response.json({
          prescriptions: enrichedPrescriptions,
          total: enrichedPrescriptions.length
        });
      }

      case 'check_status': {
        // Vérifier le statut d'une prescription sur Recip-e
        const rid = asId(body.rid);

        // En production: appel SOAP Recip-e GetPrescriptionStatus
        // Simulation
        const prescriptions = rid ? await base44.entities.Prescription.filter({ recip_e_rid: rid }) : [];

        if (prescriptions.length === 0) {
          return Response.json({ 
            error: 'Prescription non trouvée' 
          }, { status: 404 });
        }

        const prescription = prescriptions[0];
        
        return Response.json({
          rid,
          status: prescription.statut_recip_e,
          dispensed: prescription.statut_recip_e === 'Délivré',
          dispensed_at: null, // En prod: date de délivrance
          pharmacy: null, // En prod: pharmacie qui a délivré
          validity: {
            start: prescription.recip_e_validity_start,
            end: prescription.recip_e_validity_end,
            is_valid: isStillValid(prescription)
          }
        });
      }

      case 'extend_validity': {
        // Prolonger la validité d'une prescription
        const { additional_days = 3 } = body;
        const prescription_id = asId(body.prescription_id);
        const days = Number(additional_days);
        if (!Number.isInteger(days) || days < 1 || days > 365) {
          return Response.json({ error: 'Nombre de jours invalide' }, { status: 400 });
        }

        const prescriptions = await base44.entities.Prescription.filter({ 
          id: prescription_id 
        });

        if (prescriptions.length === 0) {
          return Response.json({ 
            error: 'Prescription non trouvée' 
          }, { status: 404 });
        }

        const prescription = prescriptions[0];
        // Une prescription expirée repart d'aujourd'hui, pas de l'ancienne échéance.
        const today = brusselsDate();
        const currentEnd = String(prescription.recip_e_validity_end || '').slice(0, 10);
        const newEnd = addDays(currentEnd > today ? currentEnd : today, days);

        await base44.entities.Prescription.update(prescription.id, {
          recip_e_validity_end: newEnd
        });

        return Response.json({
          success: true,
          new_validity_end: newEnd
        });
      }

      default:
        return Response.json({ error: 'Action non reconnue' }, { status: 400 });
    }
  } catch (error) {
    return serverError('recipE', error);
  }
}

/** Lit recip_e_response sans échouer sur un contenu illisible. */
function parseResponse(prescription: Record<string, any>): Record<string, any> {
  try {
    return JSON.parse(prescription.recip_e_response || '{}') || {};
  } catch {
    return {};
  }
}

// Parser le statut Recip-e
function parseRecipEStatus(prescription: Record<string, any>) {
  const status = prescription.statut_recip_e;
  const response = parseResponse(prescription);
  
  return {
    status,
    sent_at: response.sent_at,
    cancelled_at: response.cancelled_at,
    cancellation_reason: response.cancellation_reason
  };
}

// Vérifier si annulable
function canCancel(prescription: Record<string, any>) {
  return ['Brouillon', 'Envoyé'].includes(prescription.statut_recip_e) && isStillValid(prescription);
}

// Vérifier si encore valide
function isStillValid(prescription: Record<string, any>) {
  if (!prescription.recip_e_validity_end) return false;
  // Valable jusqu'à la fin du dernier jour inclus, heure belge.
  return String(prescription.recip_e_validity_end).slice(0, 10) >= brusselsDate();
}
