import React, { useState, useEffect, useMemo } from 'react';
import { differenceInYears, format } from 'date-fns';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { sanitizeRichText, escapeHtml } from '@/lib/sanitizeHtml';
import { paperHtml } from '@/lib/paperHtml';
import { printHtml } from '@/lib/printHtml';
import { recordPatientAccess } from '@/lib/auditLog';
import { emailPatient, emailRefusal } from '@/lib/patientEmail';
import {
  FileText,
  Eye,
  Send,
  Save,
  Download,
  X,
  AlertCircle,
  CheckCircle,
  Loader2,
  Mail,
  Printer
} from 'lucide-react';
import { toast } from 'sonner';
import { withPictures } from '@/lib/paperPictures';
import { plainError } from '@/lib/plainError';
import { base44 } from '@/api/base44Client';

import EHealthBoxSender from '../ehealth/EHealthBoxSender';
import { TONES } from '@/lib/paperTones';
import { documentPdf } from './documentPdf';
import { formatInami } from '@/lib/inami';
import { findSpecialty } from '@/data/specialites';
import DocumentSignature from '../ehealth/DocumentSignature';
import { LOCALE } from '@/i18n/language';

const SSIN_SYSTEM = 'https://www.ehealth.fgov.be/standards/fhir/core/NamingSystem/ssin';

// Catégorie de modèle -> type accepté par l'entité Document
const DOCUMENT_TYPE_BY_CATEGORY = {
  CERTIFICAT: 'CERTIFICATE',
  CERTIFICAT_MEDICAL: 'CERTIFICATE',
  ATTESTATION: 'ATTESTATION',
  ORDONNANCE: 'PRESCRIPTION',
  COURRIER: 'LETTER',
  LETTRE_LIAISON: 'LETTER',
  DEMANDE_EXAMEN: 'LAB_ORDER'
};

const PLACEHOLDER = /{{\s*([\w.]+)\s*}}/g;

const withoutBlanks = (html) => html.replace(PLACEHOLDER, '');

const isHtml = (text) => /<[a-z][\s\S]*>/i.test(text);

// Contenu rédigé en texte simple puis enregistré (seuls des <br>) : le rendre
// de nouveau modifiable. Renvoie null si la mise en forme est plus riche.
const simpleHtmlToText = (html) => {
  const text = html.replace(/<br\s*\/?>/gi, '\n');
  if (isHtml(text)) return null;
  return new DOMParser().parseFromString(`<pre>\n${text}</pre>`, 'text/html').body.textContent || '';
};
const textToHtml = (text) => escapeHtml(text).replace(/\r?\n/g, '<br/>');

const formatBirthDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !isNaN(date.getTime()) ? date : null;
};

const extractCity = (address) => {
  if (!address) return '';
  const parts = address.split(',');
  if (parts.length > 1) {
    const cityPart = parts[parts.length - 1].trim();
    return cityPart.split(' ').slice(1).join(' ');
  }
  return '';
};

// Valeurs des variables automatiques, dans les différentes notations des modèles
const buildAutoValues = (patient, user) => {
  const name = patient?.name?.find(n => n.use === 'official') || patient?.name?.[0] || {};
  const prenom = (name.given || []).join(' ');
  const nom = name.family || '';
  const birthDate = formatBirthDate(patient?.birthDate);
  const birth = birthDate ? birthDate.toLocaleDateString(LOCALE) : '';
  const age = birthDate ? String(differenceInYears(new Date(), birthDate)) : '';
  const address = patient?.address?.[0];
  const adresse = address
    ? [(address.line || []).join(' '), [address.postalCode, address.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
    : '';
  const civilite = patient?.gender === 'male' ? 'M.' : patient?.gender === 'female' ? 'Mme' : '';
  const niss = patient?.identifier?.find(id => id.system === SSIN_SYSTEM)?.value || '';
  const today = new Date().toLocaleDateString(LOCALE);
  return {
    current_date: today, today, date: today,
    'patient.name': `${prenom} ${nom}`.trim(),
    'patient.nom': nom, patient_nom: nom,
    'patient.prenom': prenom, patient_prenom: prenom,
    'patient.niss': niss, patient_niss: niss,
    'patient.date_naissance': birth, patient_date_naissance: birth,
    'patient.age': age, patient_age: age,
    'patient.adresse': adresse,
    'patient.telephone': patient?.telecom?.find(c => c.system === 'phone')?.value || '',
    'patient.civilite': civilite, patient_civilite: civilite,
    'doctor.name': user?.full_name || '',
    'medecin.nom': user?.full_name || '', medecin_nom: user?.full_name || '',
    'medecin.inami': formatInami(user?.numero_inami), medecin_inami: formatInami(user?.numero_inami),
    'medecin.specialite': findSpecialty(user?.specialite)?.label || user?.specialite || '',
    'medecin.adresse': user?.adresse_cabinet || '', medecin_adresse: user?.adresse_cabinet || '',
    'medecin.telephone': user?.telephone_cabinet || '',
    'medecin.email': user?.email || '',
    'medecin.ville': extractCity(user?.adresse_cabinet)
  };
};

export default function DocumentEditor({ 
  template, 
  patient, 
  onClose, 
  onSaved 
}) {
  const [currentUser, setCurrentUser] = useState(null);
  const [formData, setFormData] = useState({});
  const [content, setContent] = useState('');
  // Fixé à l'ouverture : du texte saisi contenant « <x> » reste du texte
  const [isRichContent, setIsRichContent] = useState(false);
  const [title, setTitle] = useState('');
  const [activeTab, setActiveTab] = useState('form');
  const [isSaving, setIsSaving] = useState(false);
  const [isSending, setSending] = useState(false);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [savedDocument, setSavedDocument] = useState(null);
  const [errors, setErrors] = useState({});
  const refusal = emailRefusal(patient);

  const [showEHealthBoxSender, setShowEHealthBoxSender] = useState(false);
  const [showSignature, setShowSignature] = useState(false);

  const patientName = patient.name?.find(n => n.use === 'official') || patient.name?.[0] || {};
  const patientFullName = [...(patientName.given || []), patientName.family].filter(Boolean).join(' ');
  // Un document signé ou envoyé ne se modifie plus
  const isLocked = !!savedDocument?.status && savedDocument.status !== 'DRAFT';

  const autoValues = useMemo(() => buildAutoValues(patient, currentUser), [patient, currentUser]);

  // Champs à saisir : ceux déclarés par le modèle, sinon les variables non automatiques
  const variables = useMemo(() => {
    if (template.variables) return template.variables;
    const names = [...new Set([...content.matchAll(PLACEHOLDER)].map(m => m[1]))];
    return names
      .filter(name => !(name in autoValues))
      .map(name => ({ name, label: name.replace(/[_.]/g, ' '), type: 'text' }));
  }, [template, content, autoValues]);

  // Les valeurs saisies sont échappées : elles sont injectées dans du HTML
  const previewHtml = useMemo(() => {
    const source = isRichContent ? content : textToHtml(content);
    return source.replace(PLACEHOLDER, (match, key) => {
      if (formData[key]) return textToHtml(String(formData[key]));
      if (key in autoValues) return escapeHtml(autoValues[key]);
      return key in formData ? '' : match;
    });
  }, [content, isRichContent, formData, autoValues]);

  useEffect(() => {
    loadUser();
  }, []);

  useEffect(() => {
    initializeContent();
  }, [template]);

  const loadUser = async () => {
    try {
      const user = await base44.auth.me();
      setCurrentUser(user);
    } catch (error) {
      console.error('Erreur chargement utilisateur:', error);
    }
  };

  const initializeContent = () => {
    const source = template.content_html || template.content_source || '';
    const plainText = isHtml(source) ? simpleHtmlToText(source) : source;
    setContent(plainText ?? source);
    setIsRichContent(plainText === null);
    setTitle(template.title || template.name || 'Document');
    
    const initialData = {};
    
    // Si le template contient des variables_snapshot (document existant)
    if (template.variables_snapshot) {
      Object.assign(initialData, template.variables_snapshot);
    } else {
      // Sinon, initialiser avec des valeurs vides
      template.variables?.forEach(variable => {
        initialData[variable.name] = '';
      });
    }
    
    setFormData(initialData);
    
    // Un modèle a aussi un id : seul un Document porte un patient_id
    setSavedDocument(template.id && template.patient_id ? template : null);
  };

  const validateForm = () => {
    const newErrors = {};
    
    variables.forEach(variable => {
      if (variable.required && !formData[variable.name]?.trim()) {
        newErrors[variable.name] = `${variable.label} est requis`;
      }
    });
    
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // Enregistre le document et le renvoie (null en cas d'échec)
  const handleSave = async () => {
    if (isLocked) return savedDocument;
    if (!validateForm()) {
      setActiveTab('form');
      toast.error('Veuillez remplir tous les champs requis');
      return null;
    }
    if (!title.trim() || !previewHtml.trim()) {
      setActiveTab('form');
      toast.error('Le titre et le contenu du document sont obligatoires');
      return null;
    }

    setIsSaving(true);

    try {
      const user = currentUser || await base44.auth.me();
      const documentData = {
        title: title.trim(),
        content_html: sanitizeRichText(previewHtml),
        variables_snapshot: formData
      };

      // Déjà enregistré : mettre à jour, ne pas créer un doublon
      const doc = savedDocument
        ? await base44.entities.Document.update(savedDocument.id, documentData)
        : await base44.entities.Document.create({
            ...documentData,
            patient_id: patient.id,
            type: template.document_type || DOCUMENT_TYPE_BY_CATEGORY[template.category] || 'REPORT',
            subtype: template.subcategory || template.name || '',
            status: 'DRAFT',
            template_used: template.name || '',
            created_by: user.email
          });
      const saved = { ...savedDocument, ...documentData, ...doc };
      setSavedDocument(saved);
      toast.success('Document enregistré en brouillon');
      
      if (onSaved) {
        onSaved(saved);
      }
      return saved;
    } catch (error) {
      console.error('Erreur sauvegarde document:', error);
      toast.error("Le document n'a pas été enregistré", { description: plainError(error) });
      return null;
    } finally {
      setIsSaving(false);
    }
  };

  const tracer = (action) => recordPatientAccess({
    patientId: patient.id, action, resourceType: 'Document', resourceId: savedDocument?.id
  });

  const makePdf = async (html) => documentPdf({
    title, html: withoutBlanks(html), doctor: await withPictures(currentUser), patientName: patientFullName, birthDate: autoValues['patient.date_naissance'],
  });

  /** Un champ oublié ne s'imprime pas avec ses accolades : il est dit au médecin. */
  const unfilled = [...new Set([...previewHtml.matchAll(PLACEHOLDER)].map(([, name]) => variables.find((variable) => variable.name === name)?.label || name.replace(/[_.]/g, ' ')))];
  const warnUnfilled = () => { if (unfilled.length) toast.warning(`Resté vide sur le papier : ${unfilled.join(', ')}`); };

  const handleGeneratePDF = async () => {
    setIsGeneratingPDF(true);

    try {
      const pdf = await makePdf(previewHtml);
      pdf.save(`${`${title}_${patientName.family || 'patient'}`.replace(/[^\p{L}\p{N}_-]+/gu, '_')}.pdf`);
      tracer('EXPORT');
      toast.success('PDF téléchargé');
      warnUnfilled();
    } catch (error) {
      console.error('Erreur génération PDF:', error);
      toast.error("Le PDF n'a pas pu être créé", { description: plainError(error) });
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  // L'e-mail prévient seulement qu'un document attend : il n'en donne ni le titre ni le contenu
  const handleNotifyPatient = async () => {
    setSending(true);
    try {
      await emailPatient({
        patient,
        kind: 'document'
      });
      toast.success('Patient prévenu par e-mail. Le document est à lui remettre au cabinet.');
    } catch (error) {
      console.error('E-mail au patient :', error);
      toast.error("L'e-mail n'est pas parti. Réessayez ou appelez le patient.");
    } finally {
      setSending(false);
    }
  };

  const handlePrint = async () => {
    printHtml(paperHtml({
      title, isOwnTitle: true, tone: TONES.certificat, doctor: await withPictures(currentUser), isSigned: true, date: format(new Date(), 'dd/MM/yyyy'),
      who: [['Patient', patientFullName], ['Né(e) le', autoValues['patient.date_naissance']]],
      body: `<div translate="no">${sanitizeRichText(withoutBlanks(previewHtml))}</div>`,
    }));
    tracer('PRINT');
    warnUnfilled();
  };

  return (
    <div className="fixed inset-0 bg-blue-950/60 z-50 flex items-center justify-center p-4">
      <Card className="w-full max-w-6xl h-[90vh] flex flex-col">
        <CardHeader className="border-b">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-2xl">{title}</CardTitle>
              <p className="text-sm text-slate-500 mt-1">
                Patient: {patientFullName}
              </p>
            </div>
            <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fermer">
              <X className="w-5 h-5" />
            </Button>
          </div>
        </CardHeader>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col overflow-hidden">
          <div className="border-b px-6">
            <TabsList>
              <TabsTrigger value="form">
                <FileText className="w-4 h-4 mr-2" />
                Formulaire
              </TabsTrigger>
              <TabsTrigger value="preview">
                <Eye className="w-4 h-4 mr-2" />
                Prévisualisation
              </TabsTrigger>
            </TabsList>
          </div>

          <div className="flex-1 overflow-y-auto">
            <TabsContent value="form" className="p-6 m-0">
              <fieldset disabled={isLocked} className="max-w-4xl mx-auto space-y-6">
                {isLocked && (
                  <Alert>
                    <AlertCircle className="w-4 h-4" />
                    <AlertDescription>
                      Ce document est signé ou envoyé : il ne peut plus être modifié.
                    </AlertDescription>
                  </Alert>
                )}

                <div>
                  <Label className="text-base" htmlFor="doc-title">
                    Titre<span className="text-red-500 ml-1">*</span>
                  </Label>
                  <Input
                    id="doc-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="mt-2"
                  />
                </div>

                {!isRichContent && (
                  <div>
                    <Label className="text-base" htmlFor="doc-content">
                      Contenu<span className="text-red-500 ml-1">*</span>
                    </Label>
                    <Textarea
                      id="doc-content"
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                      placeholder="Rédigez le document. Variables : {{patient.name}}, {{patient.age}}, {{today}}, {{doctor.name}}"
                      className="mt-2 min-h-[240px]"
                    />
                  </div>
                )}

                {variables.map((variable, index) => (
                  <div key={index}>
                    <Label className="text-base">
                      {variable.label}
                      {variable.required && <span className="text-red-500 ml-1">*</span>}
                    </Label>
                    
                    {variable.type === 'text' && (
                      <Input
                        value={formData[variable.name] || ''}
                        onChange={(e) => setFormData({...formData, [variable.name]: e.target.value})}
                        placeholder={variable.placeholder}
                        className="mt-2"
                      />
                    )}
                    
                    {variable.type === 'textarea' && (
                      <Textarea
                        value={formData[variable.name] || ''}
                        onChange={(e) => setFormData({...formData, [variable.name]: e.target.value})}
                        placeholder={variable.placeholder}
                        className="mt-2 min-h-[120px]"
                      />
                    )}
                    
                    {variable.type === 'select' && (
                      <Select
                        value={formData[variable.name] || ''}
                        onValueChange={(value) => setFormData({...formData, [variable.name]: value})}
                      >
                        <SelectTrigger className="mt-2">
                          <SelectValue placeholder="Sélectionner..." />
                        </SelectTrigger>
                        <SelectContent>
                          {variable.options?.map((option, i) => (
                            <SelectItem key={i} value={option}>{option}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    
                    {variable.type === 'date' && (
                      <Input
                        type="date"
                        value={formData[variable.name] || ''}
                        onChange={(e) => setFormData({...formData, [variable.name]: e.target.value})}
                        className="mt-2"
                      />
                    )}
                    
                    {errors[variable.name] && (
                      <p className="text-sm text-red-500 mt-1">{errors[variable.name]}</p>
                    )}
                  </div>
                ))}

                {variables.length === 0 && isRichContent && !isLocked && (
                  <Alert>
                    <AlertCircle className="w-4 h-4" />
                    <AlertDescription>
                      Aucune variable à compléter. Le contenu est visible dans l'onglet Prévisualisation.
                    </AlertDescription>
                  </Alert>
                )}
              </fieldset>
            </TabsContent>

            <TabsContent value="preview" className="p-6 m-0">
              <div className="max-w-4xl mx-auto">
                <div 
                  className="papier bg-papier border-2 border-slate-200 rounded-lg p-8 shadow-sm"
                  dangerouslySetInnerHTML={{ __html: sanitizeRichText(previewHtml) }}
                />
              </div>
            </TabsContent>
          </div>
        </Tabs>

        <div className="border-t p-4 sm:p-6 bg-slate-50">
          {refusal && <p className="mb-3 text-sm text-muted-foreground">Prévenir par e-mail est impossible. {refusal}</p>}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              {savedDocument && (
                <Badge className="bg-green-100 text-green-800">
                  <CheckCircle className="w-3 h-3 mr-1" />
                  Enregistré
                </Badge>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                onClick={handleSave}
                disabled={isSaving || isSending || isLocked}
              >
                {isSaving ? (
                  <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Enregistrement...</>
                ) : (
                  <><Save className="w-4 h-4 mr-2" />Enregistrer</>
                )}
              </Button>

              <Button
                variant="outline"
                onClick={handlePrint}
              >
                <Printer className="w-4 h-4 mr-2" />
                Imprimer
              </Button>

              <Button
                variant="outline"
                onClick={handleGeneratePDF}
                disabled={isGeneratingPDF}
              >
                {isGeneratingPDF ? (
                  <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Génération...</>
                ) : (
                  <><Download className="w-4 h-4 mr-2" />PDF</>
                )}
              </Button>

              <Button
                variant="outline"
                onClick={() => setShowSignature(true)}
                disabled={!savedDocument || isLocked}
                title={savedDocument ? undefined : 'Enregistrez le document avant de le signer'}
                className="border-green-600 text-green-600 hover:bg-green-50"
              >
                <FileText className="w-4 h-4 mr-2" />
                Signer (eID/itsme®)
              </Button>

              <Button
                onClick={async () => { if (await handleSave()) setShowEHealthBoxSender(true); }}
                disabled={!savedDocument || isSaving}
                title={savedDocument ? undefined : 'Enregistrez le document avant de l\'envoyer'}
                className="bg-blue-600 hover:bg-blue-700"
              >
                <Mail className="w-4 h-4 mr-2" />
                eHealthBox
              </Button>

              <Button
                onClick={handleNotifyPatient}
                disabled={!savedDocument || isSending || !!refusal}
                title={savedDocument ? undefined : 'Enregistrez le document avant de prévenir le patient'}
                variant="outline"
              >
                {isSending ? <Loader2 className="animate-spin" /> : <Send />}
                Prévenir le patient
              </Button>
            </div>
          </div>
        </div>

        {/* Modale eHealthBox */}
        {showEHealthBoxSender && savedDocument && (
          <EHealthBoxSender
            title={savedDocument.title} documentId={savedDocument.id} isReferral={savedDocument.type === 'LETTER'} patient={patient}
            warning={unfilled.length ? `Resté vide : ${unfilled.join(', ')}.` : ''}
            makePdf={() => makePdf(savedDocument.content_html)}
            onSent={async (recipient, isSimulation) => {
              // Un envoi simulé n'est pas parti : le document reste un brouillon.
              const change = { recipient, ...(!isSimulation && { status: 'SENT', sent_via: 'EHEALTHBOX', sent_at: new Date().toISOString() }) };
              await base44.entities.Document.update(savedDocument.id, change);
              setSavedDocument((now) => ({ ...now, ...change }));
              if (!isSimulation) onSaved?.();
            }}
            onClose={() => setShowEHealthBoxSender(false)}
          />
        )}

        {/* Modale signature */}
        <DocumentSignature
          document={savedDocument || {}}
          patient={patient}
          isOpen={showSignature}
          onClose={() => setShowSignature(false)}
          onSigned={() => {
            setShowSignature(false);
            setSavedDocument(prev => ({ ...prev, status: 'SIGNED' }));
            if (onSaved) onSaved();
          }}
        />
      </Card>
    </div>
  );
}