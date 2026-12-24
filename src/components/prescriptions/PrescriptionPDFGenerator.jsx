import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { 
  Download, 
  Loader2, 
  Mail, 
  Archive,
  CheckCircle,
  Printer
} from 'lucide-react';
import { toast } from 'sonner';
import { recordPatientAccess } from '@/lib/auditLog';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { emailOf, emailPatient, emailRefusal } from '@/lib/patientEmail';
import { uploadPrivateFile } from '@/lib/privateFiles';
import { formatDate } from './drugSafety';
import { buildPrescriptionPdf } from './prescriptionPdf';
import { invalidatePrescriptionQueries } from './usePatientSafetyData';

export default function PrescriptionPDFGenerator({ 
  prescription, 
  patient, 
  onGenerated,
  showActions = true 
}) {
  const queryClient = useQueryClient();
  const [isDownloading, setIsDownloading] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const { config } = useCabinetFeatures();
  // L'ordonnance reçue n'est pas rechargée après ces actions : sans état local,
  // « Enregistrer » et « Prévenir » resteraient actifs et se répéteraient.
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

  // Le médecin connecté n'est pas toujours l'auteur de l'ordonnance
  const isAuthor = !prescription?.medecin_email || currentUser?.email === prescription.medecin_email;
  const doctor = isAuthor
    ? { name: currentUser?.full_name ? `Dr ${currentUser.full_name}` : '', inami: currentUser?.numero_inami }
    : { name: prescription.medecin_email };

  const buildPdf = () => buildPrescriptionPdf({ prescription, patient, template, doctor });
  const jour = formatDate(prescription?.date_prescription, 'yyyy-MM-dd', 'sans-date');
  const tracer = (action) => recordPatientAccess({
    patientId: patient?.id || prescription.patient_id, action, resourceType: 'Prescription', resourceId: prescription.id
  });

  const handlePrint = async () => {
    // Fenêtre ouverte pendant le clic, sinon le navigateur la bloque
    const printWindow = window.open('', '_blank');
    setIsPrinting(true);
    try {
      const doc = await buildPdf();
      const url = URL.createObjectURL(doc.output('blob'));
      if (printWindow) {
        printWindow.location.href = url;
        tracer('PRINT');
      } else {
        doc.save(`ordonnance_${jour}.pdf`);
        tracer('EXPORT');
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

  // Le PDF est refait à la demande : rien n'est déposé pour un simple téléchargement
  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      const doc = await buildPdf();
      doc.save(`ordonnance_${jour}.pdf`);
      tracer('EXPORT');
    } catch (error) {
      console.error('Erreur téléchargement ordonnance:', error);
      toast.error("L'ordonnance n'a pas pu être téléchargée");
    } finally {
      setIsDownloading(false);
    }
  };

  // Dépose le PDF en privé et le range parmi les documents du patient
  const archiveMutation = useMutation({
    mutationFn: async () => {
      const doc = await buildPdf();
      const fileName = `Prescription_${jour}.pdf`;
      const file = new File([doc.output('blob')], fileName, { type: 'application/pdf' });
      const file_uri = await uploadPrivateFile(file);

      await base44.entities.PatientDocument.create({
        patient_id: patient.id,
        file_uri,
        file_name: fileName,
        file_type: 'application/pdf',
        file_size: file.size,
        document_type: 'ordonnance',
        title: `Prescription du ${formatDate(prescription.date_prescription, 'dd/MM/yyyy', '(date inconnue)')}`,
        description: `${prescription.medicaments?.length || 0} médicament(s) : ${(prescription.medicaments || []).map(m => m.nom_produit).filter(Boolean).join(', ')}`,
        document_date: formatDate(prescription.date_prescription, 'yyyy-MM-dd') || undefined,
        medecin_email: prescription.medecin_email
      });

      return base44.entities.Prescription.update(prescription.id, {
        archived_in_patient_file: true,
        pdf_generated_at: new Date().toISOString()
      }).catch((error) => {
        // Le document est bien au dossier : recommencer en créerait un second
        console.error('Ordonnance non marquée comme enregistrée:', error);
      });
    },
    onSuccess: () => {
      setIsArchived(true);
      invalidatePrescriptionQueries(queryClient);
      queryClient.invalidateQueries({ queryKey: ['patientDocuments', patient?.id] });
      toast.success('Ordonnance enregistrée dans les documents du patient');
      onGenerated?.();
    },
    onError: (error) => {
      console.error('Erreur enregistrement ordonnance:', error);
      toast.error("L'ordonnance n'a pas été enregistrée dans le dossier. Réessayez.");
    }
  });

  // L'e-mail prévient seulement qu'un document attend : ni médicament, ni pièce jointe, ni lien
  const refusal = emailRefusal(patient);
  const emailMutation = useMutation({
    mutationFn: async () => {
      await emailPatient({
        patient,
        kind: 'document',
        cabinet: config?.cabinet_name || template?.cabinet_name,
        phone: config?.contact?.phone || template?.phone
      });
      await base44.entities.Prescription.update(prescription.id, {
        email_sent: true,
        email_sent_at: new Date().toISOString(),
        email_recipient: emailOf(patient)
      }).catch((error) => {
        // L'e-mail est parti : ne pas l'annoncer comme un échec
        console.error('Ordonnance non marquée comme signalée:', error);
      });
    },
    onSuccess: () => {
      setIsEmailed(true);
      invalidatePrescriptionQueries(queryClient);
      toast.success("Patient prévenu par e-mail. L'ordonnance est à lui remettre au cabinet.");
    },
    onError: (error) => {
      console.error('E-mail au patient :', error);
      toast.error("L'e-mail n'est pas parti. Réessayez ou appelez le patient.");
    }
  });

  if (!showActions) {
    return null;
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {/* Imprimer : rien n'est envoyé ni enregistré */}
        <Button size="sm" onClick={handlePrint} disabled={isPrinting || isLoadingTemplate}>
          {isPrinting ? <Loader2 className="animate-spin" /> : <Printer />}
          Imprimer
        </Button>

        <Button size="sm" variant="outline" onClick={handleDownload} disabled={isDownloading || isLoadingTemplate}>
          {isDownloading ? <Loader2 className="animate-spin" /> : <Download />}
          Télécharger
        </Button>

        {patient?.id && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => archiveMutation.mutate()}
            disabled={isArchived || archiveMutation.isPending || isLoadingTemplate}
          >
            {archiveMutation.isPending ? <Loader2 className="animate-spin" /> : isArchived ? <CheckCircle /> : <Archive />}
            {isArchived ? 'Enregistrée au dossier' : 'Enregistrer au dossier'}
          </Button>
        )}

        <Button
          size="sm"
          variant="outline"
          onClick={() => emailMutation.mutate()}
          disabled={isEmailed || !!refusal || emailMutation.isPending || isLoadingTemplate}
        >
          {emailMutation.isPending ? <Loader2 className="animate-spin" /> : isEmailed ? <CheckCircle /> : <Mail />}
          {isEmailed ? 'Patient prévenu' : 'Prévenir par e-mail'}
        </Button>
      </div>
      {refusal && !isEmailed && <p className="text-sm text-muted-foreground">{refusal}</p>}
    </div>
  );
}