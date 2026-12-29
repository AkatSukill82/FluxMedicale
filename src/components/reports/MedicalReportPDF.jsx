import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2, Download, Printer, X } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { longDate } from '@/lib/longDate';
import { createPaper, letterhead, plain, say, TONES } from '@/lib/paper';
import { parseLocalDate } from "../agenda/agendaUtils";
import { handleError } from "../utils/ErrorHandler";
import { recordPatientAccess } from "@/lib/auditLog";
import { paperAuthor } from '@/lib/paperPictures';
import { COLON } from '@/i18n/language';

const REPORT_TYPE_LABELS = {
  consultation: "Consultation",
  hospitalisation: "Hospitalisation",
  chirurgie: "Chirurgie",
  specialiste: "Avis d'un spécialiste",
  urgence: "Urgence",
  suivi: "Suivi",
  autre: "Autre",
};

export default function MedicalReportPDF({ report, onClose }) {
  const [isGenerating, setIsGenerating] = useState(true);
  const [pdfUrl, setPdfUrl] = useState(null);

  const { data: user, isLoading: userLoading } = useQuery({
    queryKey: ["currentUser"],
    queryFn: () => base44.auth.me(),
  });

  const generatePDF = async () => {
    setIsGenerating(true);
    try {
      const doctor = await paperAuthor({ email: report.medecin_email, name: report.medecin_nom }, user);
      const dateRapport = parseLocalDate(report.date_rapport);
      const paper = createPaper({
        tone: TONES.consultation, title: plain(report.title) || say("Rapport médical"), subtitle: report.report_type && report.report_type !== "autre" ? say(REPORT_TYPE_LABELS[report.report_type] || "") : undefined,
        from: letterhead(doctor),
        date: longDate(dateRapport) || undefined,
        who: [[say("Patient"), plain(report.patient_name) || say("Non spécifié")], [say("Destinataire"), plain(report.destinataire)]],
        footer: say("Rapport médical"),
      });
      paper.note(say("Antécédents"), report.antecedents);
      paper.note(say("Observations cliniques"), report.observations);
      paper.note(say("Examens complémentaires"), report.examens_complementaires);
      paper.note(say("Diagnostic"), report.diagnostic);
      paper.note(say("Traitement"), report.traitement);
      paper.note(say("Pronostic"), report.pronostic);
      paper.note(say("Conclusion"), report.conclusion);
      const others = (report.custom_fields || []).filter((field) => field.value);
      if (others.length > 0) {
        paper.section(say("Informations complémentaires"));
        others.forEach((field) => paper.write(`${say(field.label || "")}${COLON}${plain(field.value)}`, { gap: 1.5 }));
      }
      paper.signature({ doctor });
      const doc = paper.finish();

      return URL.createObjectURL(doc.output("blob"));
    } catch (error) {
      handleError(error, "Le PDF n'a pas pu être créé");
      return null;
    } finally {
      setIsGenerating(false);
    }
  };

  // Attend l'utilisateur : son nom et son numéro INAMI figurent dans la signature.
  useEffect(() => {
    if (userLoading) return undefined;
    let isGone = false;
    let url = null;
    generatePDF().then((made) => {
      url = made;
      if (!isGone) setPdfUrl(url);
      else if (url) URL.revokeObjectURL(url);
    });
    return () => {
      isGone = true;
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userLoading, report]);

  const tracer = (action) => recordPatientAccess({
    patientId: report.patient_id, action, resourceType: "MedicalReport", resourceId: report.id,
  });

  const handleDownload = () => {
    if (!pdfUrl) return;
    const link = document.createElement("a");
    link.href = pdfUrl;
    link.download = `rapport_${report.patient_name?.replace(/\s+/g, "_") || "medical"}_${format(new Date(), "yyyyMMdd")}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    tracer("EXPORT");
    toast.success("PDF téléchargé");
  };

  const handlePrint = () => {
    if (!pdfUrl) return;
    const printWindow = window.open(pdfUrl);
    if (printWindow) {
      printWindow.onload = () => {
        printWindow.print();
      };
      tracer("PRINT");
    } else {
      toast.error("Fenêtre bloquée : autorisez les fenêtres pop-up pour imprimer.");
    }
  };

  return (
    <Dialog open={true} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Aperçu du rapport PDF</DialogTitle>
        </DialogHeader>

        <div className="flex-1 min-h-[500px] bg-gray-100 rounded-lg overflow-hidden">
          {isGenerating ? (
            <div className="flex items-center justify-center h-full">
              <div className="text-center">
                <Loader2 className="w-8 h-8 animate-spin mx-auto mb-4 text-blue-600" />
                <p className="text-gray-600">Génération du PDF en cours...</p>
              </div>
            </div>
          ) : pdfUrl ? (
            <iframe
              src={pdfUrl}
              className="w-full h-full"
              title="Aperçu PDF"
            />
          ) : (
            <div className="flex items-center justify-center h-full">
              <p className="text-gray-500">Erreur lors de la génération du PDF</p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t">
          <Button variant="outline" onClick={onClose}>
            <X className="w-4 h-4 mr-2" />
            Fermer
          </Button>
          <Button variant="outline" onClick={handlePrint} disabled={!pdfUrl}>
            <Printer className="w-4 h-4 mr-2" />
            Imprimer
          </Button>
          <Button
            onClick={handleDownload}
            disabled={!pdfUrl}
            className="bg-blue-600 hover:bg-blue-700"
          >
            <Download className="w-4 h-4 mr-2" />
            Télécharger
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}