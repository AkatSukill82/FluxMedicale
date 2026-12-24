import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import { Card, CardContent } from '@/components/ui/card';
import { Loader2, FileText, Download } from 'lucide-react';
import { toast } from 'sonner';
import { format, subMonths } from 'date-fns';
import { jsPDF } from '@/lib/pdf';
import { uploadPrivateFile } from '@/lib/privateFiles';
import { plainError } from '@/lib/plainError';
import { openPatientFile } from '../documents/fileAddress';

export default function GenerateReportModal({ isOpen, onClose, plan, progressEntries = [] }) {
  const queryClient = useQueryClient();

  const [formData, setFormData] = useState({
    report_type: 'monthly',
    period_start: format(subMonths(new Date(), 1), 'yyyy-MM-dd'),
    period_end: format(new Date(), 'yyyy-MM-dd'),
    summary: '',
    recommendations: '',
    next_steps: ''
  });

  // Calculer les stats pour la période
  const periodEntries = progressEntries.filter(e => {
    // Dates au format AAAA-MM-JJ : bornes incluses, sans décalage horaire
    const entryDate = (e.date || '').slice(0, 10);
    return entryDate >= formData.period_start && entryDate <= formData.period_end;
  });

  // null = aucune mesure d'adhérence, à distinguer de 0 %
  const adherenceScores = periodEntries.map(e => e.adherence_score).filter(s => typeof s === 'number');
  const avgAdherence = adherenceScores.length > 0
    ? Math.round(adherenceScores.reduce((sum, s) => sum + s, 0) / adherenceScores.length)
    : null;
  const adherenceLabel = avgAdherence === null ? 'non mesurée' : `${avgAdherence}%`;

  const validatePeriod = () => {
    if (formData.period_start && formData.period_end && formData.period_start <= formData.period_end) return true;
    toast.error('Indiquez une période valide');
    return false;
  };

  const generatePDF = async () => {
    const doc = new jsPDF();
    const currentUser = await base44.auth.me();
    
    // En-tête
    doc.setFontSize(18);
    doc.setTextColor(30, 64, 175);
    doc.text('Rapport de Suivi', 20, 25);
    
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Généré le ${format(new Date(), 'dd/MM/yyyy')}`, 20, 32);
    
    // Info patient et plan
    doc.setFontSize(12);
    doc.setTextColor(0);
    doc.text(`Patient: ${plan.patient_name || '-'}`, 20, 45);
    doc.text(`Plan: ${plan.title}`, 20, 52);
    doc.text(`Période: ${format(new Date(formData.period_start), 'dd/MM/yyyy')} - ${format(new Date(formData.period_end), 'dd/MM/yyyy')}`, 20, 59);
    
    // Progression
    doc.setFillColor(240, 240, 240);
    doc.rect(20, 68, 170, 25, 'F');
    doc.setFontSize(11);
    doc.text(`Progression globale: ${plan.overall_progress || 0}%`, 25, 78);
    doc.text(`Adhérence moyenne: ${adherenceLabel}`, 25, 86);
    
    let yPos = 105;

    // Écrit un titre et ses lignes, en changeant de page si nécessaire
    const writeSection = (sectionTitle, text) => {
      if (yPos > 250) {
        doc.addPage();
        yPos = 20;
      }
      doc.setFontSize(14);
      doc.setTextColor(30, 64, 175);
      doc.text(sectionTitle, 20, yPos);
      yPos += 8;
      doc.setFontSize(10);
      doc.setTextColor(0);
      doc.splitTextToSize(text, 170).forEach(line => {
        if (yPos > 268) {
          doc.addPage();
          yPos = 20;
        }
        doc.text(line, 20, yPos);
        yPos += 5;
      });
      yPos += 7;
    };
    
    if (plan.objectives?.length > 0) {
      const statusLabels = { en_cours: 'en cours', atteint: 'atteint', non_atteint: 'non atteint', en_attente: 'en attente' };
      writeSection('Objectifs', plan.objectives
        .map(obj => `- ${obj.title}: ${obj.current_value || '-'} / ${obj.target_value || '-'} ${obj.unit || ''} (${statusLabels[obj.status] || 'en cours'})`)
        .join('\n'));
    }
    if (formData.summary) writeSection('Résumé', formData.summary);
    if (formData.recommendations) writeSection('Recommandations', formData.recommendations);
    if (formData.next_steps) writeSection('Prochaines étapes', formData.next_steps);

    // Signature, en bas de la dernière page
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Dr. ${(currentUser.full_name || '').replace(/^dr\.?\s+/i, '')}`, 20, 280);
    
    return doc;
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const currentUser = await base44.auth.me();
      const doc = await generatePDF();
      
      // Générer le blob PDF
      const pdfBlob = doc.output('blob');
      const pdfFile = new File([pdfBlob], `rapport_suivi_${plan.id}_${Date.now()}.pdf`, { type: 'application/pdf' });
      
      const file_uri = await uploadPrivateFile(pdfFile);

      return base44.entities.FollowUpReport.create({
        plan_id: plan.id,
        patient_id: plan.patient_id,
        patient_name: plan.patient_name,
        report_type: formData.report_type,
        period_start: formData.period_start,
        period_end: formData.period_end,
        summary: formData.summary,
        recommendations: formData.recommendations,
        next_steps: formData.next_steps,
        ...(avgAdherence !== null && { adherence_average: avgAdherence }),
        objectives_status: (plan.objectives || []).map(obj => ({
          objective_title: obj.title,
          current_value: obj.current_value,
          target_value: obj.target_value,
          progress_percent: obj.progress_percent ?? 0
        })),
        medecin_email: currentUser.email,
        file_uri,
        sent_to_patient: false
      });
    },
    onSuccess: (report) => {
      queryClient.invalidateQueries({ queryKey: ['followUpReports'] });
      // Ouvrir ici, après l'enregistrement, serait bloqué par le navigateur
      toast.success('Rapport enregistré dans le dossier', {
        duration: 10000,
        action: {
          label: 'Ouvrir',
          onClick: () => openPatientFile(report, {
            patientId: plan.patient_id, resourceType: 'FollowUpReport', resourceId: report.id, action: 'EXPORT'
          })
        }
      });
      onClose();
    },
    onError: () => {
      toast.error("Le rapport n'a pas été enregistré. Réessayez.");
    }
  });

  const handlePreview = async () => {
    if (!validatePeriod()) return;
    try {
      const doc = await generatePDF();
      if (!window.open(doc.output('bloburl'), '_blank')) {
        toast.error('Aperçu bloqué : autorisez les fenêtres pop-up pour ce site');
      }
    } catch (error) {
      toast.error("L'aperçu n'a pas pu être préparé", { description: plainError(error) });
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="w-5 h-5" />
            Générer un rapport de suivi
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Type et période */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-2">
              <Label>Type</Label>
              <Select value={formData.report_type} onValueChange={(v) => setFormData({ ...formData, report_type: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="weekly">Hebdomadaire</SelectItem>
                  <SelectItem value="monthly">Mensuel</SelectItem>
                  <SelectItem value="quarterly">Trimestriel</SelectItem>
                  <SelectItem value="custom">Personnalisé</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Début</Label>
              <Input
                type="date"
                value={formData.period_start}
                onChange={(e) => setFormData({ ...formData, period_start: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Fin</Label>
              <Input
                type="date"
                value={formData.period_end}
                onChange={(e) => setFormData({ ...formData, period_end: e.target.value })}
              />
            </div>
          </div>

          {/* Stats aperçu */}
          <Card className="bg-slate-50">
            <CardContent className="p-3">
              <div className="grid grid-cols-3 gap-4 text-center">
                <div>
                  <p className="text-2xl font-bold text-blue-600">{plan.overall_progress || 0}%</p>
                  <p className="text-xs text-muted-foreground">Progression</p>
                </div>
                <div>
                  <p className="text-2xl font-bold text-green-600">{avgAdherence === null ? '-' : `${avgAdherence}%`}</p>
                  <p className="text-xs text-muted-foreground">Adhérence</p>
                </div>
                <div>
                  <p className="text-2xl font-bold">{periodEntries.length}</p>
                  <p className="text-xs text-muted-foreground">Mesures</p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Contenu */}
          <div className="space-y-2">
            <Label>Résumé de la période</Label>
            <Textarea
              value={formData.summary}
              onChange={(e) => setFormData({ ...formData, summary: e.target.value })}
              rows={3}
              placeholder="Résumé de l'évolution du patient..."
            />
          </div>

          <div className="space-y-2">
            <Label>Recommandations</Label>
            <Textarea
              value={formData.recommendations}
              onChange={(e) => setFormData({ ...formData, recommendations: e.target.value })}
              rows={3}
              placeholder="Conseils et ajustements recommandés..."
            />
          </div>

          <div className="space-y-2">
            <Label>Prochaines étapes</Label>
            <Textarea
              value={formData.next_steps}
              onChange={(e) => setFormData({ ...formData, next_steps: e.target.value })}
              rows={2}
              placeholder="Actions à prévoir..."
            />
          </div>

          <p className="text-xs text-muted-foreground">
            Le rapport est enregistré dans le dossier. L'envoi au patient n'est pas encore disponible.
          </p>
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={handlePreview}>
            <Download className="w-4 h-4 mr-2" />
            Aperçu
          </Button>
          <Button onClick={() => validatePeriod() && saveMutation.mutate()} disabled={saveMutation.isPending}>
            {saveMutation.isPending ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <FileText className="w-4 h-4 mr-2" />
            )}
            Générer & Sauvegarder
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}