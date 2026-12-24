import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Calendar,
  Sparkles,
  Loader2,
  Mail,
  Printer,
  Save
} from 'lucide-react';
import { toast } from 'sonner';
import { endOfDay, format, startOfDay, subMonths, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { handleError } from '../utils/ErrorHandler';
import { getPatientDisplayName, parseLocalDate } from '../agenda/agendaUtils';
import PatientPicker from '../communication/PatientPicker';
import { AiContentNotice, AiGate, aiMention } from '@/components/ai/AiGate';
import { askAi, IN_LANGUAGE, isAiRefusal } from '@/lib/ai';
import { recordPatientAccess } from '@/lib/auditLog';
import { useCabinetFeatures } from '@/lib/cabinetFeatures';
import { emailPatient, emailRefusal } from '@/lib/patientEmail';
import { printHtml } from '@/lib/printHtml';
import { escapeHtml } from '@/lib/sanitizeHtml';

// Parties du rapport, relues et corrigées par le médecin avant l'enregistrement
const SECTIONS = [
  { key: 'summary', label: 'Résumé' },
  { key: 'medical_activity', label: 'Activité de la période' },
  { key: 'patient_evolution', label: 'Évolution' },
  { key: 'attention_points', label: 'Points à vérifier (un par ligne)' },
  { key: 'recommendations', label: 'Suites à discuter (une par ligne)' }
];
const LISTES = ['attention_points', 'recommendations'];

const enTexte = (valeur) => (Array.isArray(valeur) ? valeur.join('\n') : String(valeur || '')).trim();
const enListe = (texte) => texte.split('\n').map(ligne => ligne.trim()).filter(Boolean);

const jourMois = (valeur) => {
  const date = new Date(valeur);
  return Number.isNaN(date.getTime()) ? '--' : format(date, 'dd/MM');
};

const PERIOD_OPTIONS = [
  { value: 'week', label: 'Hebdomadaire' },
  { value: 'month', label: 'Mensuel' },
  { value: 'quarter', label: 'Trimestriel' },
  { value: 'custom', label: 'Personnalisé' }
];

export default function PeriodicReportGenerator({ isOpen, onClose, patient = null }) {
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState('month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [selectedPatient, setSelectedPatient] = useState(patient?.id || '');
  const [generatedContent, setGeneratedContent] = useState(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isEmailing, setIsEmailing] = useState(false);
  const [savedReport, setSavedReport] = useState(null);
  const { config } = useCabinetFeatures();

  // L'aperçu ne vaut que pour le patient et la période qui l'ont produit.
  useEffect(() => {
    setGeneratedContent(null);
    setSavedReport(null);
  }, [selectedPatient, period, customStart, customEnd]);

  const { data: patients = [], isLoading: patientsLoading } = useQuery({
    queryKey: ['patientsForReport'],
    queryFn: () => base44.entities.Patient.list('-created_date'),
    enabled: !patient
  });

  const { data: consultations = [], isLoading: consultationsLoading } = useQuery({
    queryKey: ['consultationsForReport', selectedPatient],
    queryFn: () => base44.entities.Consultation.filter({ patient_id: selectedPatient }, '-date_consultation'),
    // Un brouillon n'est pas une conclusion médicale.
    select: (all) => all.filter((c) => c.statut !== 'Brouillon'),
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
        return { start: startOfWeek(now, { locale: dateLocale }), end: endOfWeek(now, { locale: dateLocale }) };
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
    setSavedReport(null);

    try {
      const patientData = patient || patients.find(p => p.id === selectedPatient);
      // Sans la fiche, on ne saurait pas quels noms retirer du texte envoyé à l'IA
      if (!patientData) throw new Error('fiche illisible');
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
      const plansActifs = treatmentPlans.filter(t => t.status === 'actif');

      // Sans donnée, l'IA inventerait un suivi
      if (periodConsults.length + periodPrescriptions.length + periodProgress.length + plansActifs.length === 0) {
        toast.error('Le dossier ne contient aucune donnée pour cette période.');
        return;
      }

      const contexte = `Période : du ${format(start, 'dd/MM/yyyy')} au ${format(end, 'dd/MM/yyyy')}

Consultations (${periodConsults.length}) :
${periodConsults.map(c => `- ${jourMois(c.date_consultation)} : ${c.motif || 'motif non noté'}, diagnostic : ${c.diagnostic || 'non noté'}`).join('\n')}

Prescriptions (${periodPrescriptions.length}) :
${periodPrescriptions.map(p => `- ${jourMois(p.date_prescription)} : ${p.medicaments?.map(m => m.nom_produit).join(', ') || 'non précisé'}`).join('\n')}

Plans de traitement actifs (${plansActifs.length}) :
${plansActifs.map(t => `- ${t.title} : ${t.overall_progress || 0} % de progression`).join('\n')}

Mesures (${periodProgress.length}) :
${periodProgress.slice(0, 10).map(p => `- ${jourMois(p.date)} : ${p.type} = ${p.numeric_value ?? p.value ?? ''} ${p.unit || ''}`).join('\n')}`;

      // Le nom est retiré avant l'envoi à l'IA, puis ajouté ici
      const result = await askAi({
        purpose: 'rapport de suivi périodique',
        patient: patientData,
        prompt: `Rédige ${IN_LANGUAGE} un projet de rapport de suivi pour un dossier médical belge, à partir des données ci-dessous. Le médecin le relira et le corrigera.

Règles :
- n'utilise que ces données et dis ce qui manque ;
- ne pose aucun diagnostic qui n'y figure pas ;
- ne propose ni médicament, ni dose, ni changement de traitement ;
- désigne la personne par « le patient ».

À remplir :
- title : titre court ;
- summary : résumé en deux ou trois phrases ;
- medical_activity : consultations et prescriptions de la période ;
- patient_evolution : évolution d'après les mesures ;
- attention_points : ce que le médecin devrait vérifier ;
- recommendations : suites à discuter avec le patient.

${contexte}`,
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            medical_activity: { type: 'string' },
            patient_evolution: { type: 'string' },
            attention_points: { type: 'array', items: { type: 'string' } },
            recommendations: { type: 'array', items: { type: 'string' } }
          },
          required: ['summary']
        }
      });
      if (!enTexte(result?.summary)) throw new Error('réponse vide');

      setGeneratedContent({
        ...Object.fromEntries(SECTIONS.map(({ key }) => [key, enTexte(result[key])])),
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
    } catch (error) {
      toast.error(isAiRefusal(error)
        ? error.message
        : "Le rapport n'a pas pu être rédigé. Rien n'est enregistré. Réessayez plus tard.");
    } finally {
      setIsGenerating(false);
    }
  };

  const saveReport = async () => {
    if (!generatedContent || isSaving) return;
    setIsSaving(true);
    try {
      const currentUser = await base44.auth.me();
      const contenu = {
        ...generatedContent,
        ...Object.fromEntries(LISTES.map(key => [key, enListe(generatedContent[key])]))
      };
      const report = await base44.entities.GeneratedReport.create({
        patient_id: contenu.patient_id,
        patient_name: contenu.patient_name,
        report_type: `periodic_${period}`,
        period_start: contenu.period_start,
        period_end: contenu.period_end,
        content_summary: `${contenu.summary}\n${aiMention()}`,
        data_snapshot: contenu,
        status: 'generated',
        medecin_email: currentUser.email
      });
      setSavedReport(report);
      queryClient.invalidateQueries({ queryKey: ['generatedReports'] });
      toast.success('Rapport enregistré dans le dossier');
    } catch (error) {
      handleError(error, "Le rapport n'a pas été enregistré");
    } finally {
      setIsSaving(false);
    }
  };

  const printReport = () => {
    const parties = SECTIONS.filter(({ key }) => generatedContent[key]).map(({ key, label }) => {
      const titre = `<h2>${escapeHtml(label.replace(/ \(.*\)$/, ''))}</h2>`;
      return LISTES.includes(key)
        ? `${titre}<ul>${enListe(generatedContent[key]).map(l => `<li>${escapeHtml(l)}</li>`).join('')}</ul>`
        : `${titre}<p>${escapeHtml(generatedContent[key]).replace(/\n/g, '<br/>')}</p>`;
    });
    const jour = (valeur) => format(parseLocalDate(valeur), 'dd/MM/yyyy');
    printHtml(`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(generatedContent.title)}</title>
<style>body{font-family:Arial,sans-serif;margin:2cm;line-height:1.5}h1{font-size:18pt}h2{font-size:12pt}</style></head><body>
<h1>${escapeHtml(generatedContent.title)}</h1>
<p>Patient : ${escapeHtml(generatedContent.patient_name)}<br/>Période : du ${jour(generatedContent.period_start)} au ${jour(generatedContent.period_end)}</p>
${parties.join('\n')}
<p><small>${escapeHtml(aiMention())}</small></p></body></html>`);
    recordPatientAccess({
      patientId: generatedContent.patient_id, action: 'PRINT', resourceType: 'GeneratedReport', resourceId: savedReport.id
    });
  };

  const selectedPatientData = patient || patients.find(p => p.id === selectedPatient);
  const refus = emailRefusal(selectedPatientData);

  // L'e-mail prévient seulement qu'un document attend : le rapport se remet au cabinet
  const notifyPatient = async () => {
    setIsEmailing(true);
    try {
      await emailPatient({
        patient: selectedPatientData,
        kind: 'document',
        cabinet: config?.cabinet_name,
        phone: config?.contact?.phone
      });
      toast.success('Patient prévenu par e-mail. Le rapport est à lui remettre au cabinet.');
    } catch (error) {
      console.error('E-mail au patient :', error);
      toast.error("L'e-mail n'est pas parti. Réessayez ou appelez le patient.");
    } finally {
      setIsEmailing(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !isSaving && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-blue-600" />
            Rapport de suivi périodique
          </DialogTitle>
        </DialogHeader>

        <AiGate>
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
                  onSelect={(p) => setSelectedPatient(p?.id || '')}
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
                    className={`min-h-11 px-3 py-2 rounded-2xl border text-left text-sm transition-colors ${
                      period === opt.value ? 'border-blue-500 bg-blue-50' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {opt.label}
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
            Rédiger un projet de rapport
          </Button>

          {/* Aperçu du rapport généré */}
          {generatedContent && (
            <Card>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <CardTitle className="text-base">{generatedContent.title}</CardTitle>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="outline">{generatedContent.stats.consultations} consultations</Badge>
                    <Badge variant="outline">{generatedContent.stats.prescriptions} prescriptions</Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <AiContentNotice />
                {SECTIONS.map(({ key, label }) => (
                  <div key={key} className="space-y-1">
                    <Label htmlFor={`periodique-${key}`}>{label}</Label>
                    <Textarea
                      id={`periodique-${key}`}
                      value={generatedContent[key]}
                      onChange={(e) => setGeneratedContent({ ...generatedContent, [key]: e.target.value })}
                      disabled={!!savedReport}
                      rows={4}
                    />
                  </div>
                ))}

                {savedReport ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={printReport}>
                        <Printer />
                        Imprimer
                      </Button>
                      <Button variant="outline" onClick={notifyPatient} disabled={!!refus || isEmailing}>
                        {isEmailing ? <Loader2 className="animate-spin" /> : <Mail />}
                        Prévenir le patient par e-mail
                      </Button>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {refus || "L'e-mail dit seulement qu'un document l'attend au cabinet."}
                    </p>
                  </div>
                ) : (
                  <Button onClick={saveReport} disabled={isSaving || !generatedContent.summary.trim()} className="w-full">
                    {isSaving ? <Loader2 className="animate-spin" /> : <Save />}
                    J'ai relu, enregistrer le rapport
                  </Button>
                )}
              </CardContent>
            </Card>
          )}
        </div>
        </AiGate>
      </DialogContent>
    </Dialog>
  );
}