import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Plus,
  Heart,
  AlertTriangle,
  Scissors,
  Users,
  Calendar,
  Archive,
  Edit,
  Loader2,
  Activity
} from 'lucide-react';
import { format } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { toast } from 'sonner';
import { usePermissions, PERMISSIONS } from '../auth/RBACGuard';
import { recordPatientAccess } from '@/lib/auditLog';
import { plainError } from '@/lib/plainError';
import ArchiveDialog from './ArchiveDialog';

const formatDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !isNaN(date.getTime()) ? format(date, 'dd MMMM yyyy', { locale: dateLocale }) : null;
};

// Champs propres à un type : vidés si le type change
const TYPE_FIELDS = {
  allergie: ['severity', 'allergen_type', 'reaction'],
  antecedent_familial: ['family_member'],
  chirurgie: ['surgery_type', 'hospital', 'icd10_code']
};
// Champs date ou à liste fermée : une chaîne vide y serait refusée
const NULLABLE_FIELDS = ['date_onset', 'date_end', 'severity', 'allergen_type', 'family_member'];

const TYPE_CONFIG = {
  maladie_passee: { label: 'Maladie passée', icon: Activity, color: 'bg-blue-100 text-blue-700' },
  maladie_chronique: { label: 'Maladie chronique', icon: Heart, color: 'bg-purple-100 text-purple-700' },
  allergie: { label: 'Allergie', icon: AlertTriangle, color: 'bg-red-100 text-red-700' },
  chirurgie: { label: 'Chirurgie', icon: Scissors, color: 'bg-orange-100 text-orange-700' },
  antecedent_familial: { label: 'Antécédent familial', icon: Users, color: 'bg-green-100 text-green-700' }
};

const SEVERITY_CONFIG = {
  legere: { label: 'Légère', color: 'bg-yellow-100 text-yellow-700' },
  moderee: { label: 'Modérée', color: 'bg-orange-100 text-orange-700' },
  severe: { label: 'Sévère', color: 'bg-red-100 text-red-700' },
  critique: { label: 'Critique', color: 'bg-red-200 text-red-800' }
};

const FAMILY_MEMBERS = {
  pere: 'Père', mere: 'Mère', frere: 'Frère', soeur: 'Sœur',
  grand_parent_paternel: 'Grand-parent paternel', grand_parent_maternel: 'Grand-parent maternel',
  oncle_tante: 'Oncle/Tante', autre: 'Autre'
};

/**
 * @param {boolean} [addAllergy]  ouvre d'emblée la saisie d'une allergie
 * @param {() => void} [onAddAllergyDone]  appelé quand cette saisie est fermée
 */
export default function MedicalHistoryPanel({ patientId, recordHolder, addAllergy = false, onAddAllergyDone }) {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [archivingRecord, setArchivingRecord] = useState(null);
  const [activeTab, setActiveTab] = useState('all');

  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });
  const canEdit = usePermissions(currentUser).hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA);

  const { data: records = [], isLoading, isPending } = useQuery({
    queryKey: ['medicalHistory', patientId],
    queryFn: () => base44.entities.MedicalHistory.filter({ patient_id: patientId }, '-created_date'),
    select: (all) => all.filter(r => !r.deleted_at),
    enabled: !!patientId
  });

  // Une allergie saisie ici doit aussitôt compter dans le bandeau et avant de prescrire.
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['medicalHistory', patientId] });
    queryClient.invalidateQueries({ queryKey: ['patient-safety', patientId] });
    queryClient.invalidateQueries({ queryKey: ['allergy-records'] });
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingRecord(null);
    onAddAllergyDone?.();
  };

  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.MedicalHistory.create({
      ...data,
      patient_id: patientId,
      // Encodé par un autre compte, l'élément resterait invisible pour le médecin du dossier.
      ...(recordHolder && { dossier_medecin: recordHolder })
    }),
    onSuccess: (_, data) => {
      refresh();
      toast.success(data.type === 'allergie' ? 'Allergie ajoutée' : 'Antécédent ajouté');
      closeForm();
    },
    onError: (error) => toast.error("L'ajout n'a pas été enregistré", { description: plainError(error) })
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.MedicalHistory.update(id, data),
    onSuccess: () => {
      refresh();
      toast.success('Antécédent mis à jour');
      closeForm();
    },
    onError: (error) => toast.error("La modification n'a pas été enregistrée", { description: plainError(error) })
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, fields }) => base44.entities.MedicalHistory.update(id, fields),
    onSuccess: (_, { id }) => {
      refresh();
      toast.success('Antécédent archivé');
      setArchivingRecord(null);
      recordPatientAccess({ patientId, action: 'ARCHIVE', resourceType: 'MedicalHistory', resourceId: id });
    },
    onError: (error) => toast.error("L'antécédent n'a pas été archivé", { description: plainError(error) })
  });

  const filteredRecords = activeTab === 'all' 
    ? records 
    : records.filter(r => r.type === activeTab);

  const allergies = records.filter(r => r.type === 'allergie' && r.is_active !== false);
  const chronicConditions = records.filter(r => r.type === 'maladie_chronique' && r.is_active);

  return (
    <div className="space-y-4">
      {/* Alertes importantes */}
      {(allergies.length > 0 || chronicConditions.length > 0) && (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="p-4">
            <div className="flex flex-wrap gap-2">
              {allergies.map(a => (
                <Badge
                  key={a.id}
                  variant={a.severity === 'severe' || a.severity === 'critique' ? 'destructive' : 'outline'}
                  className="gap-1"
                >
                  <AlertTriangle className="w-3 h-3" />
                  <span translate="no">{a.title}</span>
                </Badge>
              ))}
              {chronicConditions.map(c => (
                <Badge key={c.id} className="bg-purple-600 gap-1">
                  <Heart className="w-3 h-3" />
                  <span translate="no">{c.title}</span>
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <h3 className="text-lg font-semibold">Antécédents médicaux</h3>
        {canEdit && (
          <Button onClick={() => { setEditingRecord(null); setShowForm(true); }} size="sm">
            <Plus className="w-4 h-4 mr-2" />
            Ajouter
          </Button>
        )}
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="all">Tout ({records.length})</TabsTrigger>
          {Object.entries(TYPE_CONFIG).map(([key, config]) => {
            const count = records.filter(r => r.type === key).length;
            return (
              <TabsTrigger key={key} value={key} className="gap-1.5">
                <config.icon className="w-4 h-4" />
                {config.label} ({count})
              </TabsTrigger>
            );
          })}
        </TabsList>

        <TabsContent value={activeTab}>
          {isLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          ) : isPending ? (
            <p role="alert" className="py-8 text-center text-red-600">Les antécédents n'ont pas pu être lus. Vérifiez la connexion.</p>
          ) : filteredRecords.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-8 text-center">
                <Activity className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <p className="text-muted-foreground">Aucun antécédent enregistré</p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-3">
              {filteredRecords.map(record => {
                const config = TYPE_CONFIG[record.type];
                const Icon = config?.icon || Activity;
                
                return (
                  <Card key={record.id} className="hover:shadow-md transition-shadow">
                    <CardContent className="p-4">
                      <div className="flex items-start gap-3">
                        <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${config?.color || 'bg-slate-100'}`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p translate="no" className="font-semibold">{record.title}</p>
                              <div className="flex flex-wrap items-center gap-2 mt-1">
                                <Badge variant="outline" className="text-xs">{config?.label}</Badge>
                                {record.severity && (
                                  <Badge className={`text-xs ${SEVERITY_CONFIG[record.severity]?.color}`}>
                                    {SEVERITY_CONFIG[record.severity]?.label}
                                  </Badge>
                                )}
                                {record.is_active && record.type !== 'antecedent_familial' && (
                                  <Badge className="bg-green-100 text-green-700 text-xs">Actif</Badge>
                                )}
                                {record.family_member && (
                                  <Badge variant="outline" className="text-xs">
                                    {FAMILY_MEMBERS[record.family_member]}
                                  </Badge>
                                )}
                              </div>
                            </div>
                            {canEdit && <div className="flex gap-1 flex-shrink-0">
                              <Button 
                                size="icon" 
                                variant="ghost" 
                                onClick={() => { setEditingRecord(record); setShowForm(true); }}
                                aria-label={`Modifier ${record.title}`}
                                title="Modifier"
                              >
                                <Edit className="w-5 h-5" />
                              </Button>
                              <Button 
                                size="icon" 
                                variant="ghost" 
                                onClick={() => setArchivingRecord(record)}
                                aria-label={`Archiver ${record.title}`}
                                title="Archiver"
                              >
                                <Archive className="w-5 h-5" />
                              </Button>
                            </div>}
                          </div>
                          
                          {record.description && (
                            <p translate="no" className="text-sm text-muted-foreground mt-2">{record.description}</p>
                          )}
                          
                          {record.reaction && (
                            <p className="text-sm mt-1"><span className="font-medium">Réaction:</span> {record.reaction}</p>
                          )}
                          
                          {(formatDate(record.date_onset) || formatDate(record.date_end)) && (
                            <p className="text-sm text-muted-foreground mt-2 flex items-center gap-1">
                              <Calendar className="w-4 h-4" />
                              {formatDate(record.date_onset)}
                              {formatDate(record.date_end) && ` → ${formatDate(record.date_end)}`}
                            </p>
                          )}
                          
                          {record.notes && (
                            <p className="text-sm text-slate-600 mt-2">{record.notes}</p>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Form Dialog */}
      <MedicalHistoryForm
        isOpen={showForm || addAllergy}
        onClose={closeForm}
        defaultType={addAllergy ? 'allergie' : 'maladie_passee'}
        record={editingRecord}
        onSave={(data) => {
          if (editingRecord) {
            updateMutation.mutate({ id: editingRecord.id, data });
          } else {
            createMutation.mutate(data);
          }
        }}
        isLoading={createMutation.isPending || updateMutation.isPending}
      />

      <ArchiveDialog
        title={archivingRecord?.title}
        userEmail={currentUser?.email}
        isPending={archiveMutation.isPending}
        onConfirm={(fields) => archiveMutation.mutate({ id: archivingRecord.id, fields })}
        onClose={() => setArchivingRecord(null)}
      />
    </div>
  );
}

function MedicalHistoryForm({ isOpen, onClose, record, defaultType, onSave, isLoading }) {
  const [formData, setFormData] = useState({
    type: 'maladie_passee',
    title: '',
    description: '',
    date_onset: '',
    date_end: '',
    is_active: true,
    severity: '',
    allergen_type: '',
    reaction: '',
    family_member: '',
    surgery_type: '',
    hospital: '',
    icd10_code: '',
    notes: ''
  });

  React.useEffect(() => {
    if (record) {
      setFormData({
        type: record.type || 'maladie_passee',
        title: record.title || '',
        description: record.description || '',
        date_onset: record.date_onset || '',
        date_end: record.date_end || '',
        is_active: record.is_active ?? true,
        severity: record.severity || '',
        allergen_type: record.allergen_type || '',
        reaction: record.reaction || '',
        family_member: record.family_member || '',
        surgery_type: record.surgery_type || '',
        hospital: record.hospital || '',
        icd10_code: record.icd10_code || '',
        notes: record.notes || ''
      });
    } else {
      setFormData({
        type: defaultType, title: '', description: '', date_onset: '', date_end: '',
        is_active: true, severity: '', allergen_type: '', reaction: '', family_member: '',
        surgery_type: '', hospital: '', icd10_code: '', notes: ''
      });
    }
  }, [record, isOpen, defaultType]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isLoading) return;
    if (formData.date_onset && formData.date_end && formData.date_end < formData.date_onset) {
      toast.error('La date de fin précède la date de début');
      return;
    }
    const values = { ...formData, title: formData.title.trim() };
    Object.entries(TYPE_FIELDS).forEach(([type, fields]) => {
      if (type !== values.type) fields.forEach(field => { values[field] = ''; });
    });
    const cleanData = {};
    Object.entries(values).forEach(([key, value]) => {
      if (value !== '' && value !== null) cleanData[key] = value;
      // En modification, un champ vidé doit être effacé et non ignoré
      else if (record?.[key]) cleanData[key] = NULLABLE_FIELDS.includes(key) ? null : '';
    });
    onSave(cleanData);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] gap-0 p-0 sm:p-0">
        <DialogHeader className="px-4 py-4 sm:px-6 pr-14 sm:pr-14 border-b">
          <DialogTitle>{formData.type === 'allergie'
              ? (record ? 'Modifier une allergie' : 'Ajouter une allergie')
              : (record ? 'Modifier un antécédent' : 'Ajouter un antécédent')}</DialogTitle>
        </DialogHeader>
        
        <ScrollArea className="max-h-[calc(90vh-120px)]">
          <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4">
            <div>
              <Label>Type *</Label>
              <Select value={formData.type} onValueChange={(v) => setFormData({ ...formData, type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(TYPE_CONFIG).map(([key, config]) => (
                    <SelectItem key={key} value={key}>{config.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label>Titre/Nom *</Label>
              <Input
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="Ex: Diabète type 2, Pénicilline..."
                required
              />
            </div>

            <div>
              <Label>Description</Label>
              <Textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Détails..."
                rows={2}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Date début/diagnostic</Label>
                <Input
                  type="date"
                  value={formData.date_onset}
                  onChange={(e) => setFormData({ ...formData, date_onset: e.target.value })}
                />
              </div>
              <div>
                <Label>Date fin</Label>
                <Input
                  type="date"
                  value={formData.date_end}
                  onChange={(e) => setFormData({ ...formData, date_end: e.target.value })}
                />
              </div>
            </div>

            {['maladie_passee', 'maladie_chronique', 'allergie'].includes(formData.type) && (
              <div className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  id="mh-active"
                  checked={formData.is_active}
                  onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                  className="w-6 h-6"
                />
                <Label htmlFor="mh-active">
                  {formData.type === 'allergie' ? 'Allergie toujours valable (sinon, elle ne déclenche plus d\'alerte)' : 'Toujours actif'}
                </Label>
              </div>
            )}

            {/* Champs spécifiques allergies */}
            {formData.type === 'allergie' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Sévérité</Label>
                    <Select value={formData.severity} onValueChange={(v) => setFormData({ ...formData, severity: v })}>
                      <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                      <SelectContent>
                        {Object.entries(SEVERITY_CONFIG).map(([key, config]) => (
                          <SelectItem key={key} value={key}>{config.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Type d'allergène</Label>
                    <Select value={formData.allergen_type} onValueChange={(v) => setFormData({ ...formData, allergen_type: v })}>
                      <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="medicament">Médicament</SelectItem>
                        <SelectItem value="alimentaire">Alimentaire</SelectItem>
                        <SelectItem value="environnemental">Environnemental</SelectItem>
                        <SelectItem value="contact">Contact</SelectItem>
                        <SelectItem value="autre">Autre</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div>
                  <Label>Réaction</Label>
                  <Input
                    value={formData.reaction}
                    onChange={(e) => setFormData({ ...formData, reaction: e.target.value })}
                    placeholder="Ex: Urticaire, anaphylaxie..."
                  />
                </div>
              </>
            )}

            {/* Champs spécifiques antécédents familiaux */}
            {formData.type === 'antecedent_familial' && (
              <div>
                <Label>Membre de la famille</Label>
                <Select value={formData.family_member} onValueChange={(v) => setFormData({ ...formData, family_member: v })}>
                  <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(FAMILY_MEMBERS).map(([key, label]) => (
                      <SelectItem key={key} value={key}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Champs spécifiques chirurgie */}
            {formData.type === 'chirurgie' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Hôpital/Clinique</Label>
                  <Input
                    value={formData.hospital}
                    onChange={(e) => setFormData({ ...formData, hospital: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Code ICD-10</Label>
                  <Input
                    value={formData.icd10_code}
                    onChange={(e) => setFormData({ ...formData, icd10_code: e.target.value })}
                  />
                </div>
              </div>
            )}

            <div>
              <Label>Notes</Label>
              <Textarea
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                placeholder="Notes additionnelles..."
                rows={2}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
              <Button type="submit" disabled={isLoading || !formData.title.trim()}>
                {isLoading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {record ? 'Mettre à jour' : 'Ajouter'}
              </Button>
            </div>
          </form>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}