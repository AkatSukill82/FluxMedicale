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
import { dateLocale } from '@/i18n/dateLocale';
import { jsPDF } from '@/lib/pdf';
import { parseLocalDate } from "../agenda/agendaUtils";
import { handleError } from "../utils/ErrorHandler";
import { recordPatientAccess } from "@/lib/auditLog";
import { tr } from '@/i18n/translate';
import { COLON } from '@/i18n/language';

// Pas de « Dr. Dr. » quand le nom du profil contient déjà le titre.
const avecTitre = (nom) => (nom ? `Dr. ${nom.replace(/^(dr\.?|docteur)\s+/i, "")}` : "");

const REPORT_TYPE_LABELS = {
  consultation: "Consultation",
  hospitalisation: "Hospitalisation",
  chirurgie: "Chirurgie",
  specialiste: "Spécialiste",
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

  const estAuteur = !report.medecin_email || report.medecin_email === user?.email;
  const nomMedecin = report.medecin_nom || (estAuteur ? user?.full_name : "") || "";

  const generatePDF = () => {
    setIsGenerating(true);
    try {
      const doc = new jsPDF();
      const pageWidth = doc.internal.pageSize.getWidth();
      const margin = 20;
      const contentWidth = pageWidth - margin * 2;
      let y = 20;

      // Header
      doc.setFontSize(10);
      doc.setTextColor(100);
      doc.text("RAPPORT MÉDICAL", margin, y);
      doc.text(format(new Date(), "dd/MM/yyyy HH:mm"), pageWidth - margin, y, { align: "right" });
      y += 15;

      // Title
      doc.setFontSize(18);
      doc.setTextColor(0);
      const titre = doc.splitTextToSize(report.title || "Rapport médical", contentWidth);
      doc.text(titre, margin, y);
      y += 10 + (titre.length - 1) * 8;

      // Type badge
      doc.setFontSize(10);
      doc.setTextColor(80);
      doc.text(`Type: ${REPORT_TYPE_LABELS[report.report_type] || "Autre"}`, margin, y);
      y += 15;

      // Separator
      doc.setDrawColor(200);
      doc.line(margin, y, pageWidth - margin, y);
      y += 10;

      // Patient info
      doc.setFontSize(11);
      doc.setTextColor(0);
      doc.text("INFORMATIONS PATIENT", margin, y);
      y += 7;
      doc.setFontSize(10);
      doc.setTextColor(60);
      const ligne = (texte) => {
        const lignes = doc.splitTextToSize(texte, contentWidth);
        doc.text(lignes, margin, y);
        y += 6 + (lignes.length - 1) * 5;
      };
      const dateRapport = parseLocalDate(report.date_rapport);
      ligne(`Patient : ${report.patient_name || "Non spécifié"}`);
      ligne(`Date du rapport : ${dateRapport ? format(dateRapport, "dd MMMM yyyy", { locale: dateLocale }) : "-"}`);
      ligne(`Médecin : ${nomMedecin || "-"}`);
      if (report.destinataire) ligne(`Destinataire : ${report.destinataire}`);
      y += 10;

      // Helper function to add section
      const addSection = (title, content) => {
        if (!content) return;
        
        // Check if we need a new page
        if (y > 250) {
          doc.addPage();
          y = 20;
        }

        doc.setFontSize(11);
        doc.setTextColor(0);
        doc.text(tr(title).toUpperCase(), margin, y);
        y += 7;

        doc.setFontSize(10);
        doc.setTextColor(60);
        const lines = doc.splitTextToSize(content, contentWidth);
        lines.forEach((line) => {
          if (y > 280) {
            doc.addPage();
            y = 20;
          }
          doc.text(line, margin, y);
          y += 5;
        });
        y += 8;
      };

      // Content sections
      addSection("Diagnostic", report.diagnostic);
      addSection("Traitement", report.traitement);
      addSection("Pronostic", report.pronostic);
      addSection("Observations cliniques", report.observations);
      addSection("Antécédents", report.antecedents);
      addSection("Examens complémentaires", report.examens_complementaires);
      addSection("Conclusion", report.conclusion);

      // Custom fields
      if (report.custom_fields?.length > 0) {
        if (y > 250) {
          doc.addPage();
          y = 20;
        }

        doc.setFontSize(11);
        doc.setTextColor(0);
        doc.text("INFORMATIONS COMPLÉMENTAIRES", margin, y);
        y += 7;

        doc.setFontSize(10);
        doc.setTextColor(60);
        report.custom_fields.forEach((field) => {
          doc.splitTextToSize(`${tr(field.label || "")}${COLON}${field.value || ""}`, contentWidth).forEach((l) => {
            if (y > 280) {
              doc.addPage();
              y = 20;
            }
            doc.text(l, margin, y);
            y += 5;
          });
          y += 1;
        });
        y += 8;
      }

      // Footer with signature zone
      if (y > 240) {
        doc.addPage();
        y = 20;
      }
      y = Math.max(y, 240);
      doc.setDrawColor(200);
      doc.line(margin, y, pageWidth - margin, y);
      y += 15;

      doc.setFontSize(10);
      doc.setTextColor(0);
      doc.text("Signature du médecin :", margin, y);
      y += 20;
      doc.text(avecTitre(nomMedecin), margin, y);
      // Le numéro INAMI n'est connu que pour l'utilisateur connecté : ne pas l'attribuer
      // au rapport d'un confrère.
      if (estAuteur && user?.numero_inami) {
        y += 5;
        doc.setFontSize(8);
        doc.setTextColor(100);
        doc.text(`N° INAMI : ${user.numero_inami}`, margin, y);
      }

      // Generate blob URL
      const url = URL.createObjectURL(doc.output("blob"));
      setPdfUrl(url);
      return url;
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
    const url = generatePDF();
    return () => {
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