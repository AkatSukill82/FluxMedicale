import React, { useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';

import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import {
  Calendar,
  Sparkles,
  Loader2,
  Mail,
  CheckCircle2
} from 'lucide-react';
import { toast } from 'sonner';
import { endOfDay, format, startOfDay, subMonths, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from 'date-fns';
import { fr } from 'date-fns/locale';
import { handleError } from '../utils/ErrorHandler';
import { getPatientDisplayName, parseLocalDate } from '../agenda/agendaUtils';
import PatientPicker from '../communication/PatientPicker';

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/** Retire du texte libre ce qui identifie le patient avant l'envoi au modèle d'IA. */
const depersonnaliser = (texte, patient) => {
  const noms = (patient?.name || [])
    .flatMap(n => [n?.family, ...(n?.given || [])])
    .flatMap(n => (n || '').split(/\s+/))
    .filter(n => n.length > 1)
    .map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  let resultat = String(texte || '')
    .replace(/\b\d{2}[.\s]?\d{2}[.\s]?\d{2}[-.\s]?\d{3}[.\s-]?\d{2}\b/g, '[NISS]')
    .replace(/[^\s@,;]+@[^\s@,;]+/g, '[email]');
  if (noms.length > 0) {
    resultat = resultat.replace(new RegExp(`(?<![\\p{L}])(${noms.join('|')})(?![\\p{L}])`, 'giu'), '[patient]');
  }
  return resultat;
};

const jourMois = (valeur) => {
  const date = new Date(valeur);
  return Number.isNaN(date.getTime()) ? '--' : format(date, 'dd/MM');
};

const PERIOD_OPTIONS = [
  { value: 'week', label: 'Hebdomadaire', icon: '📅' },
  { value: 'month', label: 'Mensuel', icon: '📆' },
  { value: 'quarter', label: 'Trimestriel', icon: '📊' },
  { value: 'custom', label: 'Personnalisé', icon: '⚙️' }
];

export default function PeriodicReportGenerator({ isOpen, onClose, patient = null }) {
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState('month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [selectedPatient, setSelectedPatient] = useState(patient?.id || '');

  const [sendToPatient, setSendToPatient] = useState(false);
  const [additionalRecipients, setAdditionalRecipients] = useState('');
  const [generatedContent, setGeneratedContent] = useState(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  // Rapport déjà enregistré et adresses déjà servies : un nouvel essai après un échec
  // partiel ne crée pas de doublon et n'écrit pas deux fois au même destinataire.
  const enregistrement = useRef({ report: null, envoyes: [] });

  // L'aperçu ne vaut que pour le patient et la période qui l'ont produit.
  useEffect(() => {
    setGeneratedContent(null);
    enregistrement.current = { report: null, envoyes: [] };
  }, [selectedPatient, period, customStart, customEnd]);

  const { data: patients = [], isLoading: patientsLoading } = useQuery({
    queryKey: ['patientsForReport'],
    queryFn: () => base44.entities.Patient.list('-created_date'),
    enabled: !patient
  });

  const { data: consultations = [], isLoading: consultationsLoading } = useQuery({
    queryKey: ['consultationsForReport', selectedPatient],
    queryFn: () => base44.entities.Consultation.filter({ patient_id: selectedPatient }, '-date_consultation'),
    enabled: !!selectedPatient
  });

  const { data: prescriptions = [], isLoading: prescriptionsLoading } = useQuery({
    queryKey: ['prescriptionsForReport', selectedPatient],
    queryFn: () => base44.entities.Prescription.filter({ patient_id: selectedPatient }, '-date_prescription'),
    enabled: !!selectedPatient
  });

  const { data: treatmentPlans = [], isLoading: plansLoading } = useQuery({
    queryKey: ['treatmentPlansForReport', selectedPatient],
    queryFn: () => base44.entities.TreatmentPlan.filter({ patient_id: selectedPatient }, '-created_date', 50),
    enabled: !!selectedPatient
  });

  const { data: progressEntries = [], isLoading: progressLoading } = useQuery({
    queryKey: ['progressForReport', selectedPatient],
    queryFn: () => base44.entities.TreatmentProgress.filter({ patient_id: selectedPatient }, '-date'),
    enabled: !!selectedPatient
  });
  // Générer trop tôt produirait un rapport affirmant « 0 consultation ».
  const donneesEnCours = consultationsLoading || prescriptionsLoading || plansLoading || progressLoading;

  // Calculer les dates selon la période
  const getDateRange = () => {
    const now = new Date();
    switch (period) {
      case 'week':
        return { start: startOfWeek(now, { locale: fr }), end: endOfWeek(now, { locale: fr }) };
      case 'month':
        return { start: startOfMonth(now), end: endOfMonth(now) };
      case 'quarter':
        return { start: startOfDay(subMonths(now, 3)), end: now };
      case 'custom': {
        const debut = parseLocalDate(customStart);
        const fin = parseLocalDate(customEnd);
        // Dernier jour inclus en entier
        return debut && fin ? { start: debut, end: endOfDay(fin) } : null;
      }
      default:
        return { start: subMonths(now, 1), end: now };
    }
  };

  const generateReport = async () => {
    if (!selectedPatient) {
      toast.error('Veuillez sélectionner un patient');
      return;
    }

    const range = getDateRange();
    if (!range || range.start > range.end) {
      toast.error('Indiquez une date de début et une date de fin valides');
      return;
    }
    const { start, end } = range;

    setIsGenerating(true);
    setGeneratedContent(null);
    enregistrement.current = { report: null, envoyes: [] };

    try {
      const patientData = patient || patients.find(p => p.id === selectedPatient);
      const patientName = getPatientDisplayName(patientData) || 'Patient';

      // Filtrer les données par période
      const periodConsults = consultations.filter(c => {
        const d = new Date(c.date_consultation);
        return d >= start && d <= end;
      });

      const periodPrescriptions = prescriptions.filter(p => {
        const d = new Date(p.date_prescription);
        return d >= start && d <= end;
      });

      const periodProgress = progressEntries.filter(p => {
        const d = new Date(p.date);
        return d >= start && d <= end;
      });

      // Construire le contexte
      // Le nom du patient n'est pas transmis au service d'IA ; il est ajouté localement.
      const context = depersonnaliser(`
RAPPORT PÉRIODIQUE
Période: ${format(start, 'dd/MM/yyyy')} au ${format(end, 'dd/MM/yyyy')}

CONSULTATIONS (${periodConsults.length}):
${periodConsults.map(c => `- ${jourMois(c.date_consultation)} : ${c.motif || 'Consultation'} - ${c.diagnostic || 'À définir'}`).join('\n')}

PRESCRIPTIONS (${periodPrescriptions.length}):
${periodPrescriptions.map(p => `- ${jourMois(p.date_prescription)} : ${p.medicaments?.map(m => m.nom_produit).join(', ') || 'N/A'}`).join('\n')}

PLANS DE TRAITEMENT ACTIFS (${treatmentPlans.filter(t => t.status === 'actif').length}):
${treatmentPlans.filter(t => t.status === 'actif').map(t => `- ${t.title}: ${t.overall_progress || 0}% de progression`).join('\n')}

ÉVOLUTION (${periodProgress.length} mesures):
${periodProgress.slice(0, 10).map(p => `- ${jourMois(p.date)}: ${p.type} = ${p.numeric_value ?? p.value ?? ''} ${p.unit || ''}`).join('\n')}
`, patientData);

      // Générer le rapport avec l'IA
      const result = await base44.integrations.Core.InvokeLLM({
        prompt: `En tant que médecin, génère un rapport de suivi périodique professionnel et structuré basé sur ces données patient:

${context}

Le rapport doit inclure:
1. Résumé exécutif (2-3 phrases)
2. Activité médicale de la période
3. Évolution du patient
4. Points d'attention
5. Recommandations pour la période suivante

N'invente aucune donnée absente ci-dessus. Désigne la personne par « le patient ».
Génère un rapport clair, professionnel et adapté à un dossier médical belge.`,
        response_json_schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            medical_activity: { type: 'string' },
            patient_evolution: { type: 'string' },
            attention_points: { type: 'array', items: { type: 'string' } },
            recommendations: { type: 'array', items: { type: 'string' } }
          }
        }
      });

      setGeneratedContent({
        ...result,
        title: result.title || 'Rapport de suivi',
        patient_name: patientName,
        patient_id: selectedPatient,
        period_start: format(start, 'yyyy-MM-dd'),
        period_end: format(end, 'yyyy-MM-dd'),
        stats: {
          consultations: periodConsults.length,
          prescriptions: periodPrescriptions.length,
          progress_entries: periodProgress.length
        }
      });

      toast.success('Rapport généré');
    } catch (error) {
      handleError(error, 'Génération du rapport');
    } finally {
      setIsGenerating(false);
    }
  };

  const saveAndSendReport = async () => {
    if (!generatedContent || isSaving) return;

    const adresses = additionalRecipients.split(/[,;\s]+/).filter(Boolean);
    const invalides = adresses.filter(a => !EMAIL.test(a));
    if (invalides.length > 0) {
      toast.error(`Adresse(s) invalide(s) : ${invalides.join(', ')}`);
      return;
    }
    if (sendToPatient && !patientEmail) {
      toast.error('Ce patient n\'a pas d\'adresse email.');
      return;
    }
    const recipients = [...new Set([...(sendToPatient ? [patientEmail] : []), ...adresses])];

    setIsSaving(true);
    try {
      const currentUser = await base44.auth.me();

      // Sauvegarder le rapport
      const report = enregistrement.current.report || await base44.entities.GeneratedReport.create({
        patient_id: generatedContent.patient_id,
        patient_name: generatedContent.patient_name,
        report_type: `periodic_${period}`,
        period_start: generatedContent.period_start,
        period_end: generatedContent.period_end,
        content_summary: generatedContent.summary,
        data_snapshot: generatedContent,
        status: 'generated',
        medecin_email: currentUser.email
      });
      enregistrement.current.report = report;

      // Envoyer par email si demandé
      if (recipients.length > 0) {
        // Uniquement ce que l'aperçu a montré au médecin.
        const listes = [
          ['Points d\'attention', generatedContent.attention_points],
          ['Recommandations', generatedContent.recommendations]
        ].filter(([, items]) => items?.length > 0)
          .map(([titre, items]) => `${titre}\n${items.map(i => `- ${i}`).join('\n')}`);
        const corps = [
          generatedContent.title,
          `Patient : ${generatedContent.patient_name}`,
          generatedContent.summary,
          generatedContent.medical_activity,
          generatedContent.patient_evolution,
          ...listes,
          `---\n${currentUser.full_name || currentUser.email}`
        ].filter(Boolean).join('\n\n');

        const echecs = [];
        for (const email of recipients) {
          if (enregistrement.current.envoyes.some(e => e.email === email)) continue;
          try {
            await base44.integrations.Core.SendEmail({
              to: email,
              subject: `Rapport de suivi - ${format(parseLocalDate(generatedContent.period_start), 'MMMM yyyy', { locale: fr })}`,
              body: corps
            });
            enregistrement.current.envoyes.push({ email, sent_at: new Date().toISOString() });
          } catch {
            echecs.push(email);
          }
        }

        await base44.entities.GeneratedReport.update(report.id, {
          status: echecs.length > 0 ? 'error' : 'sent',
          sent_to: enregistrement.current.envoyes
        });

        if (echecs.length > 0) {
          queryClient.invalidateQueries({ queryKey: ['generatedReports'] });
          toast.error(`Rapport enregistré, mais non envoyé à : ${echecs.join(', ')}. Vous pouvez réessayer.`);
          return;
        }
        toast.success(`Rapport envoyé à ${recipients.length} destinataire(s)`);
      } else {
        toast.success('Rapport sauvegardé');
      }

      queryClient.invalidateQueries({ queryKey: ['generatedReports'] });
      onClose();
    } catch (error) {
      handleError(error, 'Enregistrement du rapport');
    } finally {
      setIsSaving(false);
    }
  };

  const selectedPatientData = patient || patients.find(p => p.id === selectedPatient);
  const patientEmail = selectedPatientData?.telecom?.find(t => t.system === 'email')?.value;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !isSaving && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-blue-600" />
            Générateur de rapports périodiques
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          {/* Configuration */}
          <div className="grid md:grid-cols-2 gap-4">
            {/* Patient */}
            {!patient && (
              <div className="space-y-2">
                <Label htmlFor="periodique-patient">Patient</Label>
                <PatientPicker
                  id="periodique-patient"
                  patients={patients}
                  isLoading={patientsLoading}
                  value={selectedPatient}
                  onSelect={(p) => { setSelectedPatient(p?.id || ''); setSendToPatient(false); }}
                />
              </div>
            )}

            {/* Période */}
            <div className="space-y-2">
              <Label>Période</Label>
              <div className="grid grid-cols-2 gap-2">
                {PERIOD_OPTIONS.map(opt => (
                  <button
                    type="button"
                    aria-pressed={period === opt.value}
                    key={opt.value}
                    onClick={() => setPeriod(opt.value)}
                    className={`p-2 rounded-lg border text-left text-sm transition-all ${
                      period === opt.value ? 'border-blue-500 bg-blue-50' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span className="mr-1">{opt.icon}</span> {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Dates personnalisées */}
          {period === 'custom' && (
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="periodique-debut">Date de début</Label>
                <Input id="periodique-debut" type="date" value={customStart} onChange={e => setCustomStart(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="periodique-fin">Date de fin</Label>
                <Input id="periodique-fin" type="date" min={customStart || undefined} value={customEnd} onChange={e => setCustomEnd(e.target.value)} />
              </div>
            </div>
          )}

          {/* Options d'envoi */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Mail className="w-4 h-4" />
                Options d'envoi
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium text-sm">Envoyer au patient</p>
                  <p className="text-xs text-muted-foreground">
                    {patientEmail || 'Aucun email'}
                  </p>
                </div>
                <Switch
                  aria-label="Envoyer au patient"
                  checked={sendToPatient}
                  onCheckedChange={setSendToPatient}
                  disabled={!patientEmail}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="periodique-dest" className="text-sm">Destinataires additionnels</Label>
                <Input
                  id="periodique-dest"
                  value={additionalRecipients}
                  onChange={e => setAdditionalRecipients(e.target.value)}
                  placeholder="email1@example.com, email2@example.com"
                />
              </div>
            </CardContent>
          </Card>

          {/* Bouton génération */}
          <Button 
            className="w-full" 
            onClick={generateReport}
            disabled={!selectedPatient || isGenerating || isSaving || donneesEnCours || (period === 'custom' && (!customStart || !customEnd))}
          >
            {isGenerating ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4 mr-2" />
            )}
            Générer le rapport
          </Button>

          {/* Aperçu du rapport généré */}
          {generatedContent && (
            <Card className="border-green-200 bg-green-50">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-green-600" />
                    {generatedContent.title}
                  </CardTitle>
                  <div className="flex gap-2">
                    <Badge variant="outline">{generatedContent.stats.consultations} consultations</Badge>
                    <Badge variant="outline">{generatedContent.stats.prescriptions} prescriptions</Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <p className="text-sm font-medium mb-1">Résumé:</p>
                  <p className="text-sm bg-white p-3 rounded border">{generatedContent.summary}</p>
                </div>

                <div>
                  <p className="text-sm font-medium mb-1">Activité médicale :</p>
                  <p className="text-sm bg-white p-3 rounded border">{generatedContent.medical_activity}</p>
                </div>

                <div>
                  <p className="text-sm font-medium mb-1">Évolution du patient :</p>
                  <p className="text-sm bg-white p-3 rounded border">{generatedContent.patient_evolution}</p>
                </div>

                {generatedContent.attention_points?.length > 0 && (
                  <div>
                    <p className="text-sm font-medium mb-1">Points d'attention:</p>
                    <ul className="text-sm bg-white p-3 rounded border space-y-1">
                      {generatedContent.attention_points.map((pt, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="text-orange-500">⚠</span> {pt}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {generatedContent.recommendations?.length > 0 && (
                  <div>
                    <p className="text-sm font-medium mb-1">Recommandations:</p>
                    <ul className="text-sm bg-white p-3 rounded border space-y-1">
                      {generatedContent.recommendations.map((rec, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="text-green-500">✓</span> {rec}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <p className="text-xs text-slate-600">
                  Texte rédigé par une IA à partir du dossier : relisez-le avant de l'enregistrer ou de l'envoyer.
                </p>

                <Button onClick={saveAndSendReport} disabled={isSaving} className="w-full">
                  {isSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Mail className="w-4 h-4 mr-2" />}
                  {sendToPatient || additionalRecipients ? 'Sauvegarder et envoyer' : 'Sauvegarder le rapport'}
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}