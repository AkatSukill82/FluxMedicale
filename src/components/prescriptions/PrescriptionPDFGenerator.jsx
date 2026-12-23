import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { 
  FileText, 
  Download, 
  Loader2, 
  Mail, 
  Archive,
  CheckCircle,
  Printer
} from 'lucide-react';
import { toast } from 'sonner';
import { formatDate, formatDuration } from './drugSafety';
import { buildPrescriptionPdf } from './prescriptionPdf';
import { getPatientFullName } from './prescriptionService';
import { invalidatePrescriptionQueries } from './usePatientSafetyData';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

export default function PrescriptionPDFGenerator({ 
  prescription, 
  patient, 
  onGenerated,
  showActions = true 
}) {
  const queryClient = useQueryClient();
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [pdfUrl, setPdfUrl] = useState(prescription?.pdf_url);
  // L'ordonnance reçue n'est pas rechargée après ces actions : sans état local,
  // « Archiver » et « Envoyer » resteraient actifs et se répéteraient.
  const [isArchived, setIsArchived] = useState(!!prescription?.archived_in_patient_file);
  const [isEmailed, setIsEmailed] = useState(!!prescription?.email_sent);

  // Récupérer le modèle du médecin
  const { data: template, isLoading: isLoadingTemplate } = useQuery({
    queryKey: ['prescriptionTemplate', prescription?.medecin_email],
    queryFn: async () => {
      const templates = await base44.entities.PrescriptionTemplate.filter({
        medecin_email: prescription.medecin_email
      });
      return templates[0] || null;
    },
    enabled: !!prescription?.medecin_email
  });

  // Récupérer les infos du médecin
  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });

  const patientName = getPatientFullName(patient);

  // Le médecin connecté n'est pas toujours l'auteur de l'ordonnance
  const isAuthor = !prescription?.medecin_email || currentUser?.email === prescription.medecin_email;
  const doctor = isAuthor
    ? { name: currentUser?.full_name ? `Dr ${currentUser.full_name}` : '', inami: currentUser?.numero_inami }
    : { name: prescription.medecin_email };
  const signatureName = template?.cabinet_name || doctor.name || 'Votre médecin';

  const buildPdf = () => buildPrescriptionPdf({ prescription, patient, template, doctor });

  const handlePrint = async () => {
    // Fenêtre ouverte pendant le clic, sinon le navigateur la bloque
    const printWindow = window.open('', '_blank');
    setIsPrinting(true);
    try {
      const doc = await buildPdf();
      const url = URL.createObjectURL(doc.output('blob'));
      if (printWindow) {
        printWindow.location.href = url;
      } else {
        doc.save(`ordonnance_${formatDate(prescription.date_prescription, 'yyyy-MM-dd', 'sans-date')}.pdf`);
        toast.info("Fenêtre bloquée par le navigateur : l'ordonnance a été téléchargée");
      }
      setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
    } catch (error) {
      console.error('Erreur impression ordonnance:', error);
      printWindow?.close();
      toast.error("L'ordonnance n'a pas pu être préparée pour l'impression");
    } finally {
      setIsPrinting(false);
    }
  };

  const generatePDF = async () => {
    setIsGenerating(true);
    
    try {
      const doc = await buildPdf();

      // Générer le PDF
      const pdfBlob = doc.output('blob');
      const pdfFile = new File([pdfBlob], `prescription_${prescription.id}.pdf`, { type: 'application/pdf' });

      // Uploader le fichier
      const { file_url } = await base44.integrations.Core.UploadFile({ file: pdfFile });

      // Mettre à jour la prescription avec l'URL du PDF
      await base44.entities.Prescription.update(prescription.id, {
        pdf_url: file_url,
        pdf_generated_at: new Date().toISOString()
      });

      setPdfUrl(file_url);
      invalidatePrescriptionQueries(queryClient);
      toast.success('PDF généré avec succès');
      onGenerated?.(file_url);

      return file_url;
    } catch (error) {
      console.error('Erreur génération PDF:', error);
      toast.error('Erreur lors de la génération du PDF');
    } finally {
      setIsGenerating(false);
    }
  };

  // Archiver dans le dossier patient
  const archiveMutation = useMutation({
    mutationFn: async () => {
      // Créer un document dans le dossier patient
      await base44.entities.PatientDocument.create({
        patient_id: patient.id,
        file_url: pdfUrl,
        file_name: `Prescription_${formatDate(prescription.date_prescription, 'yyyy-MM-dd', 'sans-date')}.pdf`,
        file_type: 'application/pdf',
        document_type: 'ordonnance',
        title: `Prescription du ${formatDate(prescription.date_prescription, 'dd/MM/yyyy', '(date inconnue)')}`,
        description: `${prescription.medicaments?.length || 0} médicament(s) : ${(prescription.medicaments || []).map(m => m.nom_produit).filter(Boolean).join(', ')}`,
        document_date: formatDate(prescription.date_prescription, 'yyyy-MM-dd') || undefined,
        medecin_email: prescription.medecin_email
      });

      // Marquer comme archivé
      await base44.entities.Prescription.update(prescription.id, {
        archived_in_patient_file: true
      });
    },
    onSuccess: () => {
      setIsArchived(true);
      invalidatePrescriptionQueries(queryClient);
      queryClient.invalidateQueries({ queryKey: ['patientDocuments', patient?.id] });
      toast.success('Prescription archivée dans le dossier patient');
    },
    onError: (error) => {
      toast.error('Erreur lors de l\'archivage');
    }
  });

  // Envoyer par email
  const sendEmailMutation = useMutation({
    mutationFn: async () => {
      const patientEmail = patient?.telecom?.find(t => t.system === 'email')?.value;
      
      if (!patientEmail) {
        throw new Error('Email du patient non disponible');
      }

      if (!pdfUrl) {
        throw new Error('PDF non généré');
      }

      // Envoyer l'email via l'intégration Core
      await base44.integrations.Core.SendEmail({
        to: patientEmail,
        subject: `Votre prescription médicale du ${formatDate(prescription.date_prescription)}`,
        body: `
          <h2>Votre prescription médicale</h2>
          <p>Bonjour ${escapeHtml(patientName)},</p>
          <p>Voici le détail de votre prescription médicale. Ce message est informatif : en pharmacie, présentez l'ordonnance signée remise par votre médecin.</p>
          <p><strong>Médicaments prescrits:</strong></p>
          <ul>
            ${(prescription.medicaments || []).map(m => `<li>${escapeHtml([m.nom_produit, m.posologie, formatDuration(m.duree_traitement)].filter(Boolean).join(' - '))}</li>`).join('')}
          </ul>
          <p>Cordialement,<br/>
          ${escapeHtml(signatureName)}</p>
          <hr/>
          <p><a href="${escapeHtml(pdfUrl)}">Télécharger la prescription (PDF)</a></p>
        `
      });

      // Mettre à jour la prescription
      await base44.entities.Prescription.update(prescription.id, {
        email_sent: true,
        email_sent_at: new Date().toISOString(),
        email_recipient: patientEmail
      });
    },
    onSuccess: () => {
      setIsEmailed(true);
      invalidatePrescriptionQueries(queryClient);
      toast.success('Prescription envoyée par email');
    },
    onError: (error) => {
      toast.error(error.message || 'Erreur lors de l\'envoi');
    }
  });

  if (!showActions) {
    return null;
  }

  return (
    <div className="flex flex-wrap gap-2">
      {/* Imprimer : rien n'est envoyé ni enregistré */}
      <Button size="sm" onClick={handlePrint} disabled={isPrinting || isLoadingTemplate}>
        {isPrinting ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Printer className="w-4 h-4 mr-1" />}
        Imprimer
      </Button>

      {/* Générer PDF */}
      <Button
        size="sm"
        variant="outline"
        onClick={generatePDF}
        disabled={isGenerating || isLoadingTemplate}
      >
        {isGenerating ? (
          <Loader2 className="w-4 h-4 mr-1 animate-spin" />
        ) : (
          <FileText className="w-4 h-4 mr-1" />
        )}
        {pdfUrl ? 'Régénérer le PDF' : 'Enregistrer le PDF'}
      </Button>

      {/* Télécharger */}
      {pdfUrl && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => window.open(pdfUrl, '_blank', 'noopener')}
        >
          <Download className="w-4 h-4 mr-1" />
          Télécharger
        </Button>
      )}

      {/* Archiver */}
      {pdfUrl && patient?.id && !isArchived && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => archiveMutation.mutate()}
          disabled={archiveMutation.isPending}
        >
          {archiveMutation.isPending ? (
            <Loader2 className="w-4 h-4 mr-1 animate-spin" />
          ) : (
            <Archive className="w-4 h-4 mr-1" />
          )}
          Archiver
        </Button>
      )}

      {isArchived && (
        <Button size="sm" variant="ghost" disabled className="text-green-600">
          <CheckCircle className="w-4 h-4 mr-1" />
          Archivé
        </Button>
      )}

      {/* Envoyer par email */}
      {pdfUrl && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => sendEmailMutation.mutate()}
          disabled={sendEmailMutation.isPending || isEmailed}
        >
          {sendEmailMutation.isPending ? (
            <Loader2 className="w-4 h-4 mr-1 animate-spin" />
          ) : (
            <Mail className="w-4 h-4 mr-1" />
          )}
          {isEmailed ? 'Envoyé' : 'Envoyer par email'}
        </Button>
      )}
    </div>
  );
}