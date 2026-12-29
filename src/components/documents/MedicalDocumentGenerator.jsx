import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { 
  FileText, 
  Download, 
  Printer,
  Search
} from 'lucide-react';
import { toast } from 'sonner';
import { withPictures } from '@/lib/paperPictures';
import { plainError } from '@/lib/plainError';
import { createPaper, letterhead, plain, say, TONES } from '@/lib/paper';
import { jsPDF } from '@/lib/pdf';
import { recordPatientAccess } from '@/lib/auditLog';
import { describeAllergies } from '../prescriptions/drugSafety';
import { usePatientSafetyData } from '../prescriptions/usePatientSafetyData';
import { LOCALE } from '@/i18n/language';
import { matchesSearch } from '@/lib/searchText';
import { format } from 'date-fns';
import SickLeaveDates from '../consultation/SickLeaveDates';
import { writeCertificate } from '../consultation/certificatePdf';
import { readMergeData } from '../letters/mergeData';
import { useQuery } from '@tanstack/react-query';

// Templates prédéfinis complets
const DOCUMENT_TEMPLATES = {
  certificates: [
    {
      id: 'cert_incapacite',
      name: 'Certificat d\'incapacité de travail',
      category: 'CERTIFICAT',
      // Le même certificat que dans la consultation. L'employeur n'y lit jamais de motif médical.
      isSickLeave: true,
      fields: [
        { name: 'date_debut', label: 'Premier jour', type: 'days', withOutings: true, required: true },
        { name: 'date_fin', label: 'Dernier jour', required: true },
        { name: 'remarques', label: 'Remarques', type: 'textarea', required: false, placeholder: "Texte imprimé sur le certificat. N'y mettez pas de diagnostic." }
      ]
    },
    {
      id: 'cert_aptitude',
      name: 'Certificat d\'aptitude sportive',
      category: 'CERTIFICAT',
      fields: [
        { name: 'sport', label: 'Sport concerné', type: 'text', required: true },
        { name: 'niveau', label: 'Niveau de pratique', type: 'select', options: ['Loisir', 'Compétition', 'Haut niveau'], required: true },
        { name: 'validite', label: 'Durée de validité', type: 'select', options: ['1 an', '6 mois', '3 mois'], required: true },
        { name: 'restrictions', label: 'Restrictions éventuelles', type: 'textarea', required: false }
      ]
    },
    {
      id: 'cert_absence_scolaire',
      name: 'Certificat d\'absence scolaire',
      category: 'CERTIFICAT',
      fields: [
        { name: 'etablissement', label: 'Établissement scolaire', type: 'text', required: false },
        { name: 'date_debut', label: 'Premier jour', type: 'days', required: true },
        { name: 'date_fin', label: 'Dernier jour', required: true },
        { name: 'motif', label: 'Motif', type: 'select', options: ['Maladie', 'Consultation médicale', 'Hospitalisation'], required: true }
      ]
    },
    {
      id: 'cert_vaccination',
      name: 'Attestation de vaccination',
      category: 'CERTIFICAT',
      fields: [
        { name: 'vaccin', label: 'Vaccin administré', type: 'text', required: true },
        { name: 'lot', label: 'Numéro de lot', type: 'text', required: true },
        { name: 'date_vaccination', label: 'Date de vaccination', type: 'date', required: true },
        { name: 'rappel', label: 'Date du prochain rappel', type: 'date', required: false }
      ]
    }
  ],
  letters: [
    {
      id: 'lettre_specialiste',
      name: 'Lettre pour spécialiste',
      category: 'LETTRE',
      closing: 'Je vous remercie de votre avis et vous prie d’agréer mes salutations confraternelles.',
      fields: [
        { name: 'specialiste', label: 'Spécialité', type: 'select', options: ['Cardiologue', 'Pneumologue', 'Gastro-entérologue', 'Neurologue', 'Dermatologue', 'ORL', 'Ophtalmologue', 'Rhumatologue', 'Endocrinologue', 'Urologue', 'Gynécologue', 'Orthopédiste', 'Psychiatre', 'Autre'], required: true },
        { name: 'nom_specialiste', label: 'Nom du spécialiste', type: 'text', required: false },
        { name: 'motif', label: 'Motif de la demande', type: 'textarea', required: true },
        { name: 'antecedents', label: 'Antécédents pertinents', type: 'textarea', required: true },
        { name: 'traitement', label: 'Traitement actuel', type: 'textarea', required: false },
        { name: 'allergies', label: 'Allergies connues', type: 'text', required: false },
        { name: 'examens', label: 'Examens déjà réalisés', type: 'textarea', required: false },
        { name: 'urgence', label: 'Degré d\'urgence', type: 'select', options: ['Non urgent', 'Semi-urgent (< 2 semaines)', 'Urgent (< 48h)'], required: true }
      ]
    },
    {
      id: 'lettre_hospitalisation',
      name: 'Lettre d\'hospitalisation',
      category: 'LETTRE',
      closing: 'Je vous remercie de le prendre en charge et vous prie d’agréer mes salutations confraternelles.',
      closingFor: { female: 'Je vous remercie de la prendre en charge et vous prie d’agréer mes salutations confraternelles.' },
      fields: [
        { name: 'hopital', label: 'Hôpital', type: 'text', required: true },
        { name: 'service', label: 'Service', type: 'text', required: true },
        { name: 'motif', label: 'Motif d\'hospitalisation', type: 'textarea', required: true },
        { name: 'histoire', label: 'Histoire de la maladie', type: 'textarea', required: true },
        { name: 'antecedents', label: 'Antécédents', type: 'textarea', required: true },
        { name: 'traitement', label: 'Traitement habituel', type: 'textarea', required: true },
        { name: 'allergies', label: 'Allergies connues', type: 'text', required: false }
      ]
    },
    {
      id: 'lettre_kine',
      name: 'Prescription kinésithérapie',
      category: 'LETTRE',
      fields: [
        { name: 'diagnostic', label: 'Diagnostic', type: 'text', required: true },
        { name: 'localisation', label: 'Localisation', type: 'text', required: true },
        { name: 'type_seances', label: 'Type de séances', type: 'select', options: ['Rééducation fonctionnelle', 'Drainage lymphatique', 'Kinésithérapie respiratoire', 'Rééducation neurologique', 'Rééducation orthopédique'], required: true },
        { name: 'nb_seances', label: 'Nombre de séances', type: 'select', options: ['9 séances', '18 séances', '60 séances'], required: true },
        { name: 'frequence', label: 'Fréquence', type: 'select', options: ['1x/semaine', '2x/semaine', '3x/semaine', '5x/semaine'], required: true },
        { name: 'remarques', label: 'Remarques', type: 'textarea', required: false }
      ]
    }
  ],
  requests: [
    {
      id: 'demande_biologie',
      name: 'Demande d\'analyses biologiques',
      category: 'DEMANDE',
      fields: [
        { name: 'analyses', label: 'Analyses demandées', type: 'textarea', required: true, placeholder: 'Ex: Hémogramme, CRP, VS, Ionogramme...' },
        { name: 'indication', label: 'Indication clinique', type: 'textarea', required: true },
        { name: 'jeun', label: 'À jeun requis', type: 'select', options: ['Oui', 'Non'], required: true },
        { name: 'urgence', label: 'Urgence', type: 'select', options: ['Non urgent', 'Sous 48h', 'Urgent'], required: true }
      ]
    },
    {
      id: 'demande_imagerie',
      name: 'Demande d\'imagerie',
      category: 'DEMANDE',
      fields: [
        { name: 'type_examen', label: 'Type d\'examen', type: 'select', options: ['Radiographie', 'Échographie', 'Scanner', 'IRM', 'Scintigraphie'], required: true },
        { name: 'zone', label: 'Zone à examiner', type: 'text', required: true },
        { name: 'indication', label: 'Indication clinique', type: 'textarea', required: true },
        { name: 'question', label: 'Question clinique', type: 'textarea', required: true },
        { name: 'urgence', label: 'Urgence', type: 'select', options: ['Non urgent', 'Semi-urgent', 'Urgent'], required: true },
        { name: 'contre_indications', label: 'Contre-indications connues', type: 'textarea', required: false }
      ]
    },
    {
      id: 'demande_ecg',
      name: 'Demande d\'ECG',
      category: 'DEMANDE',
      fields: [
        { name: 'indication', label: 'Indication', type: 'textarea', required: true },
        { name: 'symptomes', label: 'Symptômes', type: 'textarea', required: true },
        { name: 'antecedents_cardio', label: 'Antécédents cardiologiques', type: 'textarea', required: false },
        { name: 'traitement_cardio', label: 'Traitement cardiologique actuel', type: 'textarea', required: false }
      ]
    }
  ]
};

export default function MedicalDocumentGenerator({ isOpen, onClose, patient }) {
  const [activeTab, setActiveTab] = useState('certificates');
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [formData, setFormData] = useState({});
  const [currentUser, setCurrentUser] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);

  useEffect(() => {
    loadUser();
  }, []);

  // Fiche, module allergies et antécédents : le confrère reçoit la même liste que le bandeau du dossier.
  const { allergies, isLoading: isLoadingAllergies, dataUnavailable } = usePatientSafetyData(patient);
  const allergyInfo = describeAllergies({ allergies, freeText: patient?.allergies, isLoading: isLoadingAllergies, dataUnavailable });
  const allergyText = ['known', 'none'].includes(allergyInfo.status) ? allergyInfo.label : '';

  const hasAllergyField = !!selectedTemplate?.fields.some((field) => field.name === 'allergies');
  const resetForm = () => setFormData({
    ...(hasAllergyField && { allergies: allergyText }),
    ...(selectedTemplate?.fields.some((field) => field.type === 'days') && { date_debut: format(new Date(), 'yyyy-MM-dd') }),
  });

  useEffect(() => {
    if (selectedTemplate) resetForm();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTemplate, patient]);

  // Les allergies arrivent après l'ouverture : elles ne remplacent ni une saisie, ni le reste du formulaire.
  useEffect(() => {
    if (hasAllergyField) setFormData((data) => ({ ...data, allergies: data.allergies || allergyText }));
  }, [hasAllergyField, allergyText]);

  // Une lettre part avec les antécédents et le traitement du dossier. Le médecin peut les raccourcir ; ce qu'il a tapé reste.
  const hasRecordField = !!selectedTemplate?.fields.some(({ name }) => ['antecedents', 'traitement'].includes(name));
  const { data: record } = useQuery({
    queryKey: ['mergeMedical', patient?.id], enabled: isOpen && !!patient?.id && hasRecordField, staleTime: 60_000,
    queryFn: async () => { const { problems, treatments } = (await readMergeData(['medical'], [patient])).get(patient.id); return { antecedents: problems.join('\n'), traitement: treatments.join('\n') }; },
  });
  useEffect(() => {
    if (hasRecordField && record) setFormData((data) => ({ ...data, antecedents: data.antecedents || record.antecedents, traitement: data.traitement || record.traitement }));
  }, [hasRecordField, record, selectedTemplate]);

  const loadUser = async () => {
    try {
      const user = await base44.auth.me();
      setCurrentUser(user);
    } catch (error) {
      console.error('Erreur chargement utilisateur:', error);
    }
  };

  const getPatientName = () => {
    const name = patient?.name?.find(n => n.use === 'official') || patient?.name?.[0];
    return [...(name?.given || []), name?.family].filter(Boolean).join(' ') || 'Patient';
  };

  const getPatientNISS = () => {
    return patient?.identifier?.find(id => id.system?.includes('ssin'))?.value || '';
  };

  const formatDate = (date) => {
    if (!date) return '';
    return new Date(date).toLocaleDateString(LOCALE, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  };

  // print : ouvrir la boîte d'impression au lieu de télécharger
  const generatePDF = async ({ print = false } = {}) => {
    if (!selectedTemplate) return;

    // Valider les champs requis
    const missingFields = selectedTemplate.fields
      .filter(f => f.required && !formData[f.name])
      .map(f => f.label);

    if (missingFields.length > 0) {
      toast.error(`Champs requis manquants: ${missingFields.join(', ')}`);
      return;
    }

    if (formData.date_debut && formData.date_fin && formData.date_fin < formData.date_debut) {
      toast.error('La date de fin précède la date de début');
      return;
    }

    // Ouvrir pendant le clic, sinon le navigateur bloque la fenêtre
    const printWindow = print ? window.open('', '_blank') : null;
    if (print && !printWindow) {
      toast.error('Impression bloquée : autorisez les fenêtres pop-up pour ce site');
      return;
    }

    setIsGenerating(true);

    /** Le fichier part à l'imprimante ou sur le poste, et laisse une trace. */
    const deliver = (doc) => {
      const fileName = `${say(selectedTemplate.name).replace(/[^\p{L}\p{N}]+/gu, '-')}_${getPatientName().replace(/\s/g, '_')}_${formatDate(new Date()).replace(/\//g, '-')}.pdf`;
      if (print) {
        doc.autoPrint();
        printWindow.location.href = doc.output('bloburl');
      } else {
        doc.save(fileName);
        toast.success('Document généré avec succès');
      }
      recordPatientAccess({ patientId: patient?.id, action: print ? 'PRINT' : 'EXPORT', resourceType: 'Document' });
    };

    try {
      const doctor = await withPictures(currentUser);
      const doc = new jsPDF();
      if (selectedTemplate.isSickLeave) {
        writeCertificate(doc, {
          type: 'arret_travail', startDate: formData.date_debut, endDate: formData.date_fin, outings: formData.sorties,
          notes: formData.remarques, patientName: getPatientName(), birthDate: patient?.birthDate, doctor,
        });
        deliver(doc);
        return;
      }
      const niss = getPatientNISS().replace(/^(\d{2})(\d{2})(\d{2})(\d{3})(\d{2})$/, '$1.$2.$3-$4.$5');
      const paper = createPaper({
        doc, tone: selectedTemplate.category === 'CERTIFICAT' ? TONES.certificat : TONES.consultation, title: say(selectedTemplate.name), from: letterhead(doctor),
        who: [[say('Patient'), plain(getPatientName())], [say('Né(e) le'), formatDate(patient?.birthDate)], ['NISS', niss]],
      });

      // Une ligne absente laisserait croire à l'hôpital qu'il n'y a pas d'allergie.
      const values = { ...formData, ...(hasAllergyField && !formData.allergies?.trim() && { allergies: 'Non renseignées ou non vérifiées' }) };
      const filled = selectedTemplate.fields.filter(({ name }) => values[name]).map(({ name, label, type, options }) => {
        const value = values[name];
        const isDate = type === 'date' || /^\d{4}-\d{2}-\d{2}$/.test(value);
        // Un choix de la liste se traduit ; ce que le médecin a tapé reste tel quel.
        const text = isDate ? formatDate(value) : options?.includes(value) || value === 'Non renseignées ou non vérifiées' ? say(value) : plain(value);
        return { label: say(label), text, isShort: type !== 'textarea' && text.length <= 40 };
      });
      paper.facts(filled.filter(({ isShort }) => isShort).map(({ label, text }) => [label, text]));
      const { closing, closingFor } = selectedTemplate;
      if (closing) paper.write(say('Cher confrère, chère consœur,'), { gap: 3 });
      filled.filter(({ isShort }) => !isShort).forEach(({ label, text }) => paper.note(label, text));

      if (closing) paper.write(say(closingFor?.[patient?.gender] || closing), { gap: 2 });
      paper.signature({ doctor, note: selectedTemplate.category === 'CERTIFICAT' ? say('Fait pour servir et valoir ce que de droit.') : undefined });
      paper.finish();
      deliver(doc);
    } catch (error) {
      printWindow?.close();
      console.error('Erreur génération PDF:', error);
      toast.error("Le document n'a pas pu être créé", { description: plainError(error) });
    } finally {
      setIsGenerating(false);
    }
  };

  const printDocument = () => generatePDF({ print: true });

  const allTemplates = [
    ...DOCUMENT_TEMPLATES.certificates,
    ...DOCUMENT_TEMPLATES.letters,
    ...DOCUMENT_TEMPLATES.requests
  ];

  const filteredTemplates = searchTerm
    ? allTemplates.filter(t => matchesSearch(searchTerm, t.name, t.category))
    : null;

  const getTemplatesByTab = () => {
    switch (activeTab) {
      case 'certificates': return DOCUMENT_TEMPLATES.certificates;
      case 'letters': return DOCUMENT_TEMPLATES.letters;
      case 'requests': return DOCUMENT_TEMPLATES.requests;
      default: return [];
    }
  };

  const displayTemplates = filteredTemplates || getTemplatesByTab();

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] gap-0 p-0 sm:p-0">
        <DialogHeader className="px-4 pt-4 sm:px-6 sm:pt-6 pb-4 pr-14 sm:pr-14 border-b">
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Nouveau document
          </DialogTitle>
          {patient && (
            <p className="text-sm text-slate-600">
              Pour <strong>{getPatientName()}</strong>
            </p>
          )}
        </DialogHeader>

        <div className="flex h-[calc(90vh-140px)] flex-col sm:flex-row">
          {/* Liste des templates */}
          <div className="h-2/5 shrink-0 border-b sm:h-auto sm:w-1/3 sm:border-b-0 sm:border-r">
            <div className="p-4 border-b">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <Input
                  placeholder="Rechercher..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>

            {!searchTerm && (
              <Tabs value={activeTab} onValueChange={setActiveTab} className="px-2 pt-2">
                <TabsList>
                  <TabsTrigger value="certificates" className="text-xs">Certificats</TabsTrigger>
                  <TabsTrigger value="letters" className="text-xs">Lettres</TabsTrigger>
                  <TabsTrigger value="requests" className="text-xs">Demandes</TabsTrigger>
                </TabsList>
              </Tabs>
            )}

            <ScrollArea className="h-[calc(100%-120px)]">
              <div className="p-2 space-y-1">
                {displayTemplates.map(template => (
                  <button
                    key={template.id}
                    onClick={() => setSelectedTemplate(template)}
                    className={`w-full text-left p-3 rounded-lg transition-colors ${
                      selectedTemplate?.id === template.id
                        ? 'bg-blue-100 border-blue-300 border'
                        : 'hover:bg-slate-100 border border-transparent'
                    }`}
                  >
                    <p className="font-medium text-sm">{template.name}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <Badge variant="outline" className="text-xs">
                        {template.category}
                      </Badge>
                    </div>
                  </button>
                ))}
              </div>
            </ScrollArea>
          </div>

          {/* Formulaire */}
          <div className="min-h-0 min-w-0 flex-1 flex flex-col">
            {selectedTemplate ? (
              <>
                <ScrollArea className="flex-1 p-4 sm:p-6">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-lg font-semibold">{selectedTemplate.name}</h3>
                      <Badge>{selectedTemplate.category}</Badge>
                    </div>

                    {selectedTemplate.fields.filter(field => field.type).map(field => (field.type === 'days' ? (
                      <SickLeaveDates
                        key={field.name} start={formData.date_debut} end={formData.date_fin} outings={formData.sorties} withOutings={!!field.withOutings}
                        onChange={({ start, end, outings }) => setFormData({ ...formData, date_debut: start, date_fin: end, sorties: outings })}
                      />
                    ) : (
                      <div key={field.name} className="space-y-2">
                        <Label htmlFor={`document-${field.name}`} className={field.required ? 'after:content-["*"] after:text-red-500 after:ml-1' : ''}>
                          {field.label}
                        </Label>
                        
                        {field.type === 'text' && (
                          <Input
                            id={`document-${field.name}`}
                            value={formData[field.name] || ''}
                            onChange={(e) => setFormData({...formData, [field.name]: e.target.value})}
                            placeholder={field.placeholder}
                          />
                        )}
                        
                        {field.type === 'textarea' && (
                          <Textarea
                            id={`document-${field.name}`}
                            value={formData[field.name] || ''}
                            onChange={(e) => setFormData({...formData, [field.name]: e.target.value})}
                            placeholder={field.placeholder}
                            className="min-h-[100px]"
                          />
                        )}
                        
                        {field.type === 'date' && (
                          <Input
                            id={`document-${field.name}`}
                            type="date"
                            value={formData[field.name] || ''}
                            onChange={(e) => setFormData({...formData, [field.name]: e.target.value})}
                          />
                        )}
                        
                        {field.type === 'select' && (
                          <Select
                            value={formData[field.name] || ''}
                            onValueChange={(value) => setFormData({...formData, [field.name]: value})}
                          >
                            <SelectTrigger id={`document-${field.name}`}>
                              <SelectValue placeholder="Sélectionner..." />
                            </SelectTrigger>
                            <SelectContent>
                              {field.options.map(opt => (
                                <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </div>
                    )))}
                  </div>
                </ScrollArea>

                <div className="p-4 border-t flex flex-wrap gap-3 justify-end">
                  <Button variant="outline" onClick={resetForm}>
                    Effacer
                  </Button>
                  <Button variant="outline" onClick={printDocument} disabled={isGenerating}>
                    <Printer className="w-4 h-4 mr-2" />
                    Imprimer
                  </Button>
                  <Button 
                    onClick={() => generatePDF()} 
                    disabled={isGenerating}
                    className="bg-blue-600 hover:bg-blue-700"
                  >
                    <Download className="w-4 h-4 mr-2" />
                    {isGenerating ? 'Génération...' : 'Télécharger PDF'}
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-center p-6">
                <div>
                  <FileText className="w-16 h-16 mx-auto text-slate-300 mb-4" />
                  <p className="text-slate-500">
                    Sélectionnez un modèle de document
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}