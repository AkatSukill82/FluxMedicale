import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { 
  FileText, 
  Plus,
  Trash2, 
  Edit2,
  Copy,
  Stethoscope
} from 'lucide-react';
import { toast } from 'sonner';
import { DEFAULT_CONSULTATION_TEMPLATES } from '@/components/consultation-templates/defaultTemplates';
import { categoryOf, ownFirst } from '@/components/consultation-templates/order';

const DEFAULT_TEMPLATES = DEFAULT_CONSULTATION_TEMPLATES;

export default function ConsultationTemplates({ isOpen, onClose, onSelectTemplate }) {
  const queryClient = useQueryClient();
  const [showEditor, setShowEditor] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');

  const { data: currentUser } = useQuery({ queryKey: ['currentUser'], queryFn: () => base44.auth.me() });

  // Charger les templates personnalisés depuis le user
  const { data: userTemplates = [], isLoading } = useQuery({
    queryKey: ['consultationTemplates'],
    queryFn: async () => {
      const user = await base44.auth.me();
      return user.consultation_templates || [];
    }
  });

  const allTemplates = [...DEFAULT_TEMPLATES, ...userTemplates];

  const saveMutation = useMutation({
    mutationFn: async (templates) => {
      await base44.auth.updateMe({ consultation_templates: templates });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['consultationTemplates'] });
      toast.success('Modèle enregistré');
    },
    onError: () => toast.error('Le modèle n\'a pas pu être enregistré')
  });

  const handleSaveTemplate = (template) => {
    const newTemplates = editingTemplate?.id && !editingTemplate.id.startsWith('default_')
      ? userTemplates.map(t => t.id === editingTemplate.id ? template : t)
      : [...userTemplates, { ...template, id: `custom_${Date.now()}` }];
    
    saveMutation.mutate(newTemplates);
    setShowEditor(false);
    setEditingTemplate(null);
  };

  const handleDeleteTemplate = (templateId) => {
    if (templateId.startsWith('default_')) {
      toast.error('Un modèle fourni avec le logiciel ne se supprime pas');
      return;
    }
    const newTemplates = userTemplates.filter(t => t.id !== templateId);
    saveMutation.mutate(newTemplates);
  };

  const handleDuplicateTemplate = (template) => {
    setEditingTemplate({
      ...template,
      id: null,
      name: `${template.name} (copie)`,
      is_default: false
    });
    setShowEditor(true);
  };

  const filteredTemplates = allTemplates.filter(t =>
    t.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    t.category?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const categories = ownFirst(new Set(allTemplates.map(t => t.category).filter(Boolean)), currentUser?.specialite);

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-blue-600" />
            Modèles de consultation
          </DialogTitle>
        </DialogHeader>

        {showEditor ? (
          <TemplateEditor
            template={editingTemplate}
            category={categoryOf(currentUser?.specialite)}
            onSave={handleSaveTemplate}
            onCancel={() => {
              setShowEditor(false);
              setEditingTemplate(null);
            }}
          />
        ) : (
          <>
            <div className="flex gap-3 mb-4">
              <Input
                placeholder="Rechercher un modèle"
                aria-label="Rechercher un modèle"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="flex-1"
              />
              <Button onClick={() => {
                setEditingTemplate(null);
                setShowEditor(true);
              }}>
                <Plus className="w-4 h-4 mr-2" />
                Créer
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-6">
              {categories.map(category => {
                const categoryTemplates = filteredTemplates.filter(t => t.category === category);
                if (categoryTemplates.length === 0) return null;

                return (
                  <div key={category}>
                    <h3 className="text-sm font-semibold text-muted-foreground mb-3">
                      {category}
                    </h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {categoryTemplates.map(template => (
                        <Card 
                          key={template.id}
                          className="cursor-pointer hover:border-blue-300 hover:shadow-sm transition-all"
                        >
                          <CardContent className="p-4">
                            <div className="flex items-start justify-between gap-3">
                              <button
                                type="button"
                                className="min-h-11 flex-1 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                onClick={() => {
                                  onSelectTemplate(template);
                                  onClose();
                                }}
                              >
                                <span className="flex items-center gap-2 font-medium">
                                  <Stethoscope className="w-5 h-5 shrink-0 text-blue-600" />
                                  {template.name}
                                </span>
                                {template.is_default && (
                                  <Badge variant="outline" className="mt-2">Fourni avec le logiciel</Badge>
                                )}
                              </button>
                              <div className="flex gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`Copier le modèle ${template.name}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDuplicateTemplate(template);
                                  }}
                                >
                                  <Copy />
                                </Button>
                                {!template.is_default && (
                                  <>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      aria-label={`Modifier le modèle ${template.name}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingTemplate(template);
                                        setShowEditor(true);
                                      }}
                                    >
                                      <Edit2 />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      aria-label={`Supprimer le modèle ${template.name}`}
                                      className="text-red-600 hover:text-red-700"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDeleteTemplate(template.id);
                                      }}
                                    >
                                      <Trash2 />
                                    </Button>
                                  </>
                                )}
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function TemplateEditor({ template, category = 'Général', onSave, onCancel }) {
  const [formData, setFormData] = useState({
    name: template?.name || '',
    category: template?.category || category,
    content: template?.content || {
      motif: '',
      anamnese: '',
      examen_clinique: '',
      diagnostic: '',
      prescriptions: ''
    }
  });

  const handleContentChange = (field, value) => {
    setFormData(prev => ({
      ...prev,
      content: { ...prev.content, [field]: value }
    }));
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label>Nom du modèle</Label>
          <Input
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            placeholder="Ex: Suivi diabète"
          />
        </div>
        <div>
          <Label>Catégorie</Label>
          <Input
            value={formData.category}
            onChange={(e) => setFormData({ ...formData, category: e.target.value })}
            placeholder="Ex: Endocrinologie"
          />
        </div>
      </div>

      <div className="space-y-3">
        <div>
          <Label>Motif de consultation</Label>
          <Input
            value={formData.content.motif}
            onChange={(e) => handleContentChange('motif', e.target.value)}
            placeholder="Motif pré-rempli"
          />
        </div>
        <div>
          <Label>Anamnèse</Label>
          <Textarea
            value={formData.content.anamnese}
            onChange={(e) => handleContentChange('anamnese', e.target.value)}
            placeholder="Texte d'anamnèse, avec des [champs à remplir]"
            rows={3}
          />
        </div>
        <div>
          <Label>Examen clinique</Label>
          <Textarea
            value={formData.content.examen_clinique}
            onChange={(e) => handleContentChange('examen_clinique', e.target.value)}
            placeholder="Points à examiner, avec des [champs à remplir]"
            rows={3}
          />
        </div>
        <div>
          <Label>Diagnostic</Label>
          <Input
            value={formData.content.diagnostic}
            onChange={(e) => handleContentChange('diagnostic', e.target.value)}
            placeholder="Diagnostic type"
          />
        </div>
        <div>
          <Label>Prescriptions</Label>
          <Textarea
            value={formData.content.prescriptions}
            onChange={(e) => handleContentChange('prescriptions', e.target.value)}
            placeholder="Prescriptions habituelles"
            rows={2}
          />
        </div>
      </div>

      <p className="text-sm text-muted-foreground">
        Écrivez entre crochets ce qui reste à remplir, par exemple [température]. Le logiciel le rappelle avant d&apos;enregistrer.
      </p>

      <div className="flex justify-end gap-3 pt-4 border-t">
        <Button variant="outline" onClick={onCancel}>Annuler</Button>
        <Button 
          onClick={() => onSave(formData)}
          disabled={!formData.name}
        >
          Enregistrer
        </Button>
      </div>
    </div>
  );
}