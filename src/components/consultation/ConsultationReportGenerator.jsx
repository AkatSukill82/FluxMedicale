import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  FileText,
  Download,
  Settings,
  Eye,
  Loader2,
  Building2,
  User,
  Stethoscope,
  Activity,
  Pill,
  FileCode
} from 'lucide-react';
import { format } from 'date-fns';
import { atTime } from '@/i18n/dateLocale';
import { longDate } from '@/lib/longDate';
import { recordPatientAccess } from '@/lib/auditLog';
import { formatInami } from '@/lib/inami';
import { headName } from '@/lib/names';
import { createPaper, plain, say, TONES, WIDTH, X } from '@/lib/paper';
import { withPictures } from '@/lib/paperPictures';
import { doctorLines } from '@/lib/paperTones';
import { toast } from 'sonner';
import { marksOf } from '../drawings/drawing';
import { drawOnPaper, sizeIn } from '../drawings/drawingExport';
import { modelOf } from '../drawings/models';
import { showNumber } from '../measures/measures';
import { vitalsText } from './consultationPayload';

const REPORT_SECTIONS = [
  { id: 'motif', label: 'Motif de consultation', icon: FileText },
  { id: 'anamnese', label: 'Anamnèse', icon: User },
  { id: 'examen', label: 'Examen clinique', icon: Stethoscope },
  { id: 'vitals', label: 'Constantes vitales', icon: Activity },
  { id: 'diagnostic', label: 'Diagnostic', icon: FileText },
  { id: 'codes', label: 'Codes CISP-2 / ICD-10', icon: FileCode },
  { id: 'prescriptions', label: 'Prescriptions', icon: Pill },
];

export default function ConsultationReportGenerator({ 
  isOpen, 
  onClose, 
  consultation, 
  patient,
  vitalSigns,
  diagnosisCodes,
  prescriptions,
  drawings = [],
}) {
  const [selectedSections, setSelectedSections] = useState(
    REPORT_SECTIONS.map(s => s.id)
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  
  const [headerConfig, setHeaderConfig] = useState({
    cabinetName: '',
    address: '',
    phone: '',
    email: '',
    inami: ''
  });
  
  const [footerConfig, setFooterConfig] = useState({
    text: 'Document confidentiel - Usage médical uniquement',
    showDate: true,
    showPageNumbers: true
  });

  // Charger les paramètres du médecin
  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });

  // Charger le template de prescription existant pour récupérer les infos cabinet
  const { data: prescriptionTemplate } = useQuery({
    queryKey: ['prescriptionTemplate', currentUser?.email],
    queryFn: async () => {
      const templates = await base44.entities.PrescriptionTemplate.filter({ medecin_email: currentUser.email });
      return templates[0] || null;
    },
    enabled: !!currentUser?.email
  });

  // En-tête repris du modèle d'ordonnance, sinon du profil du médecin.
  useEffect(() => {
    if (!currentUser || prescriptionTemplate === undefined) return;
    setHeaderConfig({
      cabinetName: headName(prescriptionTemplate, currentUser),
      address: prescriptionTemplate?.address || currentUser.adresse_cabinet || '',
      phone: prescriptionTemplate?.phone || currentUser.telephone_cabinet || '',
      email: prescriptionTemplate?.email || currentUser.email || '',
      inami: formatInami(currentUser.numero_inami || prescriptionTemplate?.inami_number)
    });
  }, [currentUser, prescriptionTemplate]);

  const toggleSection = (sectionId) => {
    setSelectedSections(prev => 
      prev.includes(sectionId) 
        ? prev.filter(id => id !== sectionId)
        : [...prev, sectionId]
    );
  };

  const getPatientName = () => {
    if (!patient) return 'Patient inconnu';
    const officialName = patient.name?.find(n => n.use === 'official') || patient.name?.[0] || {};
    return `${(officialName.given || []).join(' ')} ${officialName.family || ''}`.trim();
  };

  const getPatientNISS = () => {
    return patient?.identifier?.find(id => id.system?.includes('ssin'))?.value || '';
  };

  const generatePDF = async () => {
    setIsGenerating(true);
    
    try {
      const doctor = await withPictures(currentUser);
      const [specialty] = doctorLines({ specialite: doctor?.specialite });
      const date = consultation?.date_consultation ? new Date(consultation.date_consultation) : new Date();
      const paper = createPaper({
        tone: TONES.consultation, title: say('Rapport de consultation'), date: longDate(date, atTime('d MMMM yyyy')),
        from: {
          logo: doctor?.logo, name: headerConfig.cabinetName,
          lines: [specialty && say(specialty.text), headerConfig.inami && say(`N° INAMI : ${headerConfig.inami}`), plain(headerConfig.address), headerConfig.phone && say(`Tél. : ${headerConfig.phone}`), plain(headerConfig.email)].filter(Boolean),
        },
        who: [[say('Patient'), plain(getPatientName())], [say('Né(e) le'), patient?.birthDate ? format(new Date(patient.birthDate), 'dd/MM/yyyy') : ''], ['NISS', plain(getPatientNISS())]],
        footer: [say(footerConfig.text), footerConfig.showDate && say(`Généré le ${format(new Date(), atTime('dd/MM/yyyy'))}`)].filter(Boolean).join('\n'),
      });
      const shows = (section) => selectedSections.includes(section);

      if (shows('motif')) paper.note(say('Motif de consultation'), consultation?.motif);
      if (shows('anamnese')) paper.note(say('Anamnèse'), consultation?.anamnese);

      if (shows('vitals') && vitalSigns && vitalsText(vitalSigns)) {
        const { systolic, diastolic, weight, height, pain_score: pain } = vitalSigns;
        paper.section(say('Constantes vitales'));
        paper.tiles([
          systolic && diastolic && ['Tension artérielle', `${systolic}/${diastolic} mmHg`],
          vitalSigns.heart_rate && ['Fréquence cardiaque', `${vitalSigns.heart_rate} bpm`],
          vitalSigns.temperature && ['Température', `${vitalSigns.temperature} °C`],
          vitalSigns.spo2 && ['SpO2', `${vitalSigns.spo2} %`],
          vitalSigns.respiratory_rate && ['Fréquence respiratoire', `${vitalSigns.respiratory_rate} /min`],
          weight && ['Poids', `${weight} kg`],
          height && ['Taille', `${height} cm`],
          weight && height && ['IMC', (weight / (height / 100) ** 2).toFixed(1)],
          pain !== undefined && pain !== null && pain !== '' && ['Douleur (EVA)', `${pain}/10`],
          vitalSigns.glycemia && ['Glycémie', `${vitalSigns.glycemia} mg/dL`],
          ...(vitalSigns.own_values || []).map((own) => [own.name, own.text || `${showNumber(own.value)} ${own.unit}`.trim()]),
        ].filter(Boolean).map(([label, value]) => [say(label), plain(value)]));
      }

      if (shows('examen')) paper.note(say('Examen clinique'), consultation?.examen_clinique);
      if (shows('examen')) {
        for (const drawing of drawings) {
          const { height } = sizeIn(drawing, 88, 95);
          paper.section(say(modelOf(drawing.modele).label));
          paper.room(height + 4);
          const top = paper.y;
          const { width } = drawOnPaper(paper.doc, drawing, X, top, 88, 95);
          marksOf(drawing).filter(({ texte }) => texte.trim()).forEach(({ number, texte }) => paper.write(plain(`${number}. ${texte}`), { x: X + width + 6, width: WIDTH - width - 6, gap: 1 }));
          paper.y = Math.max(paper.y, top + height) + 5;
        }
      }
      if (shows('diagnostic')) paper.note(say('Diagnostic'), consultation?.diagnostic);
      if (shows('codes') && diagnosisCodes?.length > 0) {
        paper.section(say('Codes diagnostiques'));
        paper.table(['Système', 'Code', 'Description'].map(say), diagnosisCodes.map((code) => [plain(code.system || '-'), plain(code.code), say(code.label || code.description || '')]));
      }
      if (shows('prescriptions')) {
        paper.note(say('Traitement et conseils'), consultation?.traitement);
        if (prescriptions?.length > 0) {
          paper.section(say('Prescriptions'));
          paper.table(['Médicament', 'Posologie', 'Durée'].map(say), prescriptions.map((med) => [
            med.nom_produit || med.product_name || med.name,
            med.posologie || [med.dosage_prescribed || med.dosage, med.frequency].filter(Boolean).join(' - '),
            med.duree_traitement || med.duration,
          ].map(plain)));
        }
      }
      paper.signature({ doctor });
      if (!footerConfig.showPageNumbers) paper.isNumbered = false;
      const doc = paper.finish();

      // Télécharger le PDF
      const fileName = `consultation_${getPatientName().replace(/\s+/g, '_')}_${format(new Date(), 'yyyyMMdd')}.pdf`;
      doc.save(fileName);
      recordPatientAccess({ patientId: patient?.id || consultation?.patient_id, action: 'EXPORT', resourceType: 'Rapport de consultation', resourceId: consultation?.id });
      
      onClose();
    } catch (error) {
      console.error('Erreur génération PDF:', error);
      toast.error('Le PDF n\'a pas pu être généré');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-blue-600" />
            Générer un rapport de consultation
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          {/* Sections à inclure */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Settings className="w-4 h-4" />
                Sections à inclure
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3">
                {REPORT_SECTIONS.map(section => (
                  <div key={section.id} className="flex items-center space-x-2">
                    <Checkbox
                      id={section.id}
                      checked={selectedSections.includes(section.id)}
                      onCheckedChange={() => toggleSection(section.id)}
                    />
                    <Label htmlFor={section.id} className="flex items-center gap-2 cursor-pointer">
                      <section.icon className="w-4 h-4 text-slate-500" />
                      {section.label}
                    </Label>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 mt-4">
                <Button 
                  variant="outline" 
                  size="sm"
                  onClick={() => setSelectedSections(REPORT_SECTIONS.map(s => s.id))}
                >
                  Tout sélectionner
                </Button>
                <Button 
                  variant="outline" 
                  size="sm"
                  onClick={() => setSelectedSections([])}
                >
                  Tout désélectionner
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Configuration en-tête */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Building2 className="w-4 h-4" />
                En-tête du document
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="cabinetName">Nom du cabinet</Label>
                  <Input
                    id="cabinetName"
                    value={headerConfig.cabinetName}
                    onChange={(e) => setHeaderConfig({...headerConfig, cabinetName: e.target.value})}
                    placeholder="Cabinet médical Dr..."
                  />
                </div>
                <div>
                  <Label htmlFor="inami">N° INAMI</Label>
                  <Input
                    id="inami"
                    value={headerConfig.inami}
                    onChange={(e) => setHeaderConfig({...headerConfig, inami: e.target.value})}
                    placeholder="1-XXXXX-XX-XXX"
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="address">Adresse</Label>
                <Input
                  id="address"
                  value={headerConfig.address}
                  onChange={(e) => setHeaderConfig({...headerConfig, address: e.target.value})}
                  placeholder="Rue, numéro, code postal, ville"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="phone">Téléphone</Label>
                  <Input
                    id="phone"
                    value={headerConfig.phone}
                    onChange={(e) => setHeaderConfig({...headerConfig, phone: e.target.value})}
                    placeholder="+32 ..."
                  />
                </div>
                <div>
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={headerConfig.email}
                    onChange={(e) => setHeaderConfig({...headerConfig, email: e.target.value})}
                    placeholder="contact@cabinet.be"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Configuration pied de page */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Pied de page</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="footerText">Texte du pied de page</Label>
                <Input
                  id="footerText"
                  value={footerConfig.text}
                  onChange={(e) => setFooterConfig({...footerConfig, text: e.target.value})}
                  placeholder="Document confidentiel..."
                />
              </div>
              <div className="flex gap-6">
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="showDate"
                    checked={footerConfig.showDate}
                    onCheckedChange={(checked) => setFooterConfig({...footerConfig, showDate: checked})}
                  />
                  <Label htmlFor="showDate">Afficher la date de génération</Label>
                </div>
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="showPageNumbers"
                    checked={footerConfig.showPageNumbers}
                    onCheckedChange={(checked) => setFooterConfig({...footerConfig, showPageNumbers: checked})}
                  />
                  <Label htmlFor="showPageNumbers">Afficher les numéros de page</Label>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Aperçu des données */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Eye className="w-4 h-4" />
                Aperçu des données
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="bg-slate-50 rounded-lg p-4 space-y-2 text-sm">
                <p><strong>Patient:</strong> {getPatientName()}</p>
                <p><strong>Date:</strong> {consultation?.date_consultation 
                  ? format(new Date(consultation.date_consultation), 'dd/MM/yyyy HH:mm') 
                  : format(new Date(), 'dd/MM/yyyy HH:mm')}</p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {selectedSections.map(sectionId => {
                    const section = REPORT_SECTIONS.find(s => s.id === sectionId);
                    return (
                      <Badge key={sectionId} variant="secondary">
                        {section?.label}
                      </Badge>
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Actions */}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={onClose}>
              Annuler
            </Button>
            <Button 
              onClick={generatePDF} 
              disabled={isGenerating || selectedSections.length === 0}
              className="gap-2"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Génération...
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  Télécharger le PDF
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}