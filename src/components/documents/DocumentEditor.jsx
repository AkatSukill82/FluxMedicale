import React, { useState, useEffect, useMemo } from 'react';
import { differenceInYears } from 'date-fns';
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
import { base44 } from '@/api/base44Client';

import EHealthBoxSender from '../ehealth/EHealthBoxSender';
import DocumentSignature from '../ehealth/DocumentSignature';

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
  const birth = birthDate ? birthDate.toLocaleDateString('fr-BE') : '';
  const age = birthDate ? String(differenceInYears(new Date(), birthDate)) : '';
  const address = patient?.address?.[0];
  const adresse = address
    ? [(address.line || []).join(' '), [address.postalCode, address.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
    : '';
  const civilite = patient?.gender === 'male' ? 'M.' : patient?.gender === 'female' ? 'Mme' : '';
  const niss = patient?.identifier?.find(id => id.system === SSIN_SYSTEM)?.value || '';
  const today = new Date().toLocaleDateString('fr-BE');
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
    'medecin.inami': user?.numero_inami || '', medecin_inami: user?.numero_inami || '',
    'medecin.specialite': user?.specialite || '',
    'medecin.adresse': user?.adresse_cabinet || '', medecin_adresse: user?.adresse_cabinet || '',
    'medecin.telephone': user?.telephone_cabinet || '',
    'medecin.email': user?.email || '',
    'medecin.ville': extractCity(user?.adresse_cabinet)
  };
};

// Texte brut d'un contenu HTML, sauts de ligne conservés (pour le PDF)
const htmlToText = (html) => {
  const withBreaks = sanitizeRichText(html)
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<br\s*\/?>|<\/(p|div|h[1-6]|li|tr)>|<hr[^>]*>/gi, '$&\n')
    .replace(/<\/t[dh]>/gi, '$&  ');
  const text = new DOMParser().parseFromString(withBreaks, 'text/html').body.textContent || '';
  return text.replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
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
  const [recipientEmail, setRecipientEmail] = useState('');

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
      toast.error('Erreur lors de la sauvegarde');
      return null;
    } finally {
      setIsSaving(false);
    }
  };

  const handleGeneratePDF = async () => {
    setIsGeneratingPDF(true);

    try {
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
      const margin = 20;
      const bottom = pdf.internal.pageSize.getHeight() - margin;
      const width = pdf.internal.pageSize.getWidth() - 2 * margin;
      let y = margin;

      const write = (text, size, lineHeight) => {
        pdf.setFontSize(size);
        pdf.splitTextToSize(text, width).forEach(line => {
          if (y > bottom) {
            pdf.addPage();
            y = margin;
          }
          pdf.text(line, margin, y);
          y += lineHeight;
        });
      };

      write(title, 16, 8);
      y += 4;
      write(htmlToText(previewHtml), 11, 6);

      pdf.save(`${`${title}_${patientName.family || 'patient'}`.replace(/[^\p{L}\p{N}_-]+/gu, '_')}.pdf`);
      toast.success('PDF téléchargé');
    } catch (error) {
      console.error('Erreur génération PDF:', error);
      toast.error('Erreur lors de la génération du PDF');
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  const handleSendEmail = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail.trim())) {
      toast.error('Veuillez saisir un email destinataire valide');
      return;
    }
    if (!confirm(`Envoyer ce document médical à ${recipientEmail.trim()} par email non chiffré ?`)) return;

    setSending(true);

    // Enregistrer d'abord : ce qui part doit être ce qui est conservé au dossier
    const doc = await handleSave();
    if (!doc) {
      setSending(false);
      return;
    }

    try {
      await base44.integrations.Core.SendEmail({
        to: recipientEmail.trim(),
        subject: `Document médical - ${title}`,
        body: `
          <h2>${escapeHtml(title)}</h2>
          <p>Bonjour,</p>
          <p>Veuillez trouver ci-dessous le document médical concernant ${escapeHtml(patientFullName)}.</p>
          <hr/>
          ${sanitizeRichText(previewHtml)}
          <hr/>
          <p>Cordialement,<br/>
          Dr. ${escapeHtml(currentUser?.full_name || '')}<br/>
          ${escapeHtml(currentUser?.numero_inami || '')}</p>
        `
      });

      await base44.entities.Document.update(doc.id, {
        status: 'SENT',
        sent_via: 'EMAIL',
        sent_at: new Date().toISOString(),
        recipient: {
          email: recipientEmail.trim()
        }
      });
      setSavedDocument({ ...doc, status: 'SENT', sent_via: 'EMAIL' });

      toast.success('Document envoyé par email');
      
      if (onSaved) {
        onSaved();
      }
    } catch (error) {
      console.error('Erreur envoi email:', error);
      toast.error('Erreur lors de l\'envoi');
    } finally {
      setSending(false);
    }
  };

  const handlePrint = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      toast.error('Impression bloquée : autorisez les fenêtres pop-up pour ce site');
      return;
    }
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${escapeHtml(title)}</title>
          <style>
            body { font-family: Arial, sans-serif; margin: 40px; }
            @media print {
              body { margin: 0; }
            }
          </style>
        </head>
        <body>
          ${sanitizeRichText(previewHtml)}
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.print();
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
                  className="bg-white border-2 border-slate-200 rounded-lg p-8 shadow-sm"
                  dangerouslySetInnerHTML={{ __html: sanitizeRichText(previewHtml) }}
                />
              </div>
            </TabsContent>
          </div>
        </Tabs>

        <div className="border-t p-6 bg-slate-50">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              {savedDocument && (
                <Badge className="bg-green-100 text-green-800">
                  <CheckCircle className="w-3 h-3 mr-1" />
                  Enregistré
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-2">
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
                onClick={() => setShowEHealthBoxSender(true)}
                disabled={!savedDocument}
                title={savedDocument ? undefined : 'Enregistrez le document avant de l\'envoyer'}
                className="bg-blue-600 hover:bg-blue-700"
              >
                <Mail className="w-4 h-4 mr-2" />
                eHealthBox
              </Button>

              <div className="flex items-center gap-2 border-l pl-2">
                <Input
                  placeholder="Email destinataire"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  type="email"
                  className="w-64"
                />
                <Button
                  onClick={handleSendEmail}
                  disabled={isSending}
                  variant="outline"
                >
                  {isSending ? (
                    <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Envoi...</>
                  ) : (
                    <><Send className="w-4 h-4 mr-2" />Email</>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Modale eHealthBox */}
        {showEHealthBoxSender && savedDocument && (
          <div className="fixed inset-0 bg-blue-950/60 z-50 flex items-center justify-center p-4">
            <div className="max-w-2xl w-full">
              <EHealthBoxSender
                document={savedDocument}
                patient={patient}
                onSent={() => {
                  setShowEHealthBoxSender(false);
                  setSavedDocument(prev => ({ ...prev, status: 'SENT', sent_via: 'EHEALTHBOX' }));
                  if (onSaved) onSaved();
                }}
                onClose={() => setShowEHealthBoxSender(false)}
              />
            </div>
          </div>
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