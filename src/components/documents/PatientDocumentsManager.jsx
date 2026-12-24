import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  FileText,
  Upload,
  Search,
  Grid3X3,
  List,
  Filter,
  MoreVertical,
  ExternalLink,
  Archive,
  Eye,
  Calendar,
  Image,
  FileIcon,
  X,
  Loader2,
  FolderOpen,
  Stethoscope,
  Receipt,
  Mail,
  FileCheck,
  Radio,
  Link2,
  Lock,
  Tag
} from 'lucide-react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { toast } from 'sonner';
import { usePermissions, PERMISSIONS } from '../auth/RBACGuard';
import { recordPatientAccess } from '@/lib/auditLog';
import { uploadPrivateFile } from '@/lib/privateFiles';
import ArchiveDialog from '../patients/ArchiveDialog';
import PrivateImage from './PrivateImage';
import { openPatientFile, useFileUrl } from './fileAddress';

const MAX_FILE_SIZE = 10 * 1024 * 1024;

// Première date exploitable parmi celles fournies
const formatFirstDate = (values, pattern) => {
  const value = values.find(v => v && !isNaN(new Date(v).getTime()));
  return value ? format(new Date(value), pattern, { locale: fr }) : 'Date inconnue';
};

const DOCUMENT_TYPES = {
  resultat_labo: { label: 'Résultat de laboratoire', icon: Stethoscope, color: 'bg-green-100 text-green-800' },
  radiographie: { label: 'Radiographie', icon: Radio, color: 'bg-purple-100 text-purple-800' },
  scanner: { label: 'Scanner', icon: Radio, color: 'bg-violet-100 text-violet-800' },
  irm: { label: 'IRM', icon: Radio, color: 'bg-fuchsia-100 text-fuchsia-800' },
  echographie: { label: 'Échographie', icon: Radio, color: 'bg-pink-100 text-pink-800' },
  ecg: { label: 'ECG', icon: Stethoscope, color: 'bg-red-100 text-red-800' },
  compte_rendu: { label: 'Compte-rendu', icon: FileText, color: 'bg-blue-100 text-blue-800' },
  ordonnance: { label: 'Ordonnance', icon: FileCheck, color: 'bg-orange-100 text-orange-800' },
  courrier: { label: 'Courrier', icon: Mail, color: 'bg-cyan-100 text-cyan-800' },
  certificat: { label: 'Certificat', icon: FileCheck, color: 'bg-indigo-100 text-indigo-800' },
  facture: { label: 'Facture', icon: Receipt, color: 'bg-yellow-100 text-yellow-800' },
  autre: { label: 'Autre', icon: FileIcon, color: 'bg-slate-100 text-slate-800' }
};

const formatFileSize = (bytes) => {
  if (!bytes) return '';
  const k = 1024;
  const sizes = ['o', 'Ko', 'Mo', 'Go'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
};

const isImageFile = (fileType) => fileType?.startsWith('image/');
const isPdfFile = (fileType) => fileType === 'application/pdf';

export default function PatientDocumentsManager({ patient, consultationId = null, showLinkToConsultation = true }) {
  const queryClient = useQueryClient();
  const [viewMode, setViewMode] = useState('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [filterLinked, setFilterLinked] = useState('all'); // all, linked, unlinked
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [linkingDoc, setLinkingDoc] = useState(null);
  const [archivingDoc, setArchivingDoc] = useState(null);

  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });
  const canEdit = usePermissions(currentUser).hasPermission(PERMISSIONS.EDIT_MEDICAL_DATA);

  const { data: documents = [], isLoading, isError } = useQuery({
    queryKey: ['patientDocuments', patient.id, consultationId],
    queryFn: async () => {
      const filter = { patient_id: patient.id };
      if (consultationId) filter.consultation_id = consultationId;
      const docs = await base44.entities.PatientDocument.filter(filter, '-document_date', 200);
      return docs.filter(doc => !doc.deleted_at);
    }
  });

  const { data: consultations = [] } = useQuery({
    queryKey: ['patientConsultations', patient.id],
    queryFn: () => base44.entities.Consultation.filter({ patient_id: patient.id }, '-date_consultation', 50),
    enabled: showLinkToConsultation
  });

  const linkMutation = useMutation({
    mutationFn: ({ docId, consultId }) => base44.entities.PatientDocument.update(docId, { consultation_id: consultId }),
    onSuccess: (_, { consultId }) => {
      queryClient.invalidateQueries({ queryKey: ['patientDocuments'] });
      toast.success(consultId ? 'Document lié à la consultation' : 'Liaison retirée');
      setLinkingDoc(null);
    },
    onError: (error) => toast.error(`Liaison impossible : ${error.message}`)
  });

  const archiveMutation = useMutation({
    mutationFn: ({ doc, fields }) => base44.entities.PatientDocument.update(doc.id, fields),
    onSuccess: (_, { doc }) => {
      recordPatientAccess({ patientId: patient.id, action: 'ARCHIVE', resourceType: 'PatientDocument', resourceId: doc.id });
      queryClient.invalidateQueries({ queryKey: ['patientDocuments'] });
      toast.success('Document archivé');
      setArchivingDoc(null);
    },
    onError: (error) => toast.error(`Archivage impossible : ${error.message}`)
  });

  // Filtrage des documents
  const filteredDocuments = documents.filter(doc => {
    const matchesSearch = !searchQuery || 
      doc.title?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      doc.file_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      doc.description?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      doc.tags?.some(tag => tag.toLowerCase().includes(searchQuery.toLowerCase()));
    
    const matchesType = filterType === 'all' || doc.document_type === filterType;
    
    const matchesLinked = filterLinked === 'all' || 
      (filterLinked === 'linked' && doc.consultation_id) ||
      (filterLinked === 'unlinked' && !doc.consultation_id);
    
    return matchesSearch && matchesType && matchesLinked;
  });

  const getConsultationLabel = (consultId) => {
    const consult = consultations.find(c => c.id === consultId);
    if (!consult) return null;
    return formatFirstDate([consult.date_consultation], 'dd/MM/yyyy') + ' - ' + (consult.motif || 'Consultation');
  };

  const handleOpen = (doc) => openPatientFile(doc, {
    patientId: patient.id, resourceType: 'PatientDocument', resourceId: doc.id, action: 'EXPORT'
  });

  const handlePreview = (doc) => {
    setPreviewDoc(doc);
    recordPatientAccess({ patientId: patient.id, action: 'VIEW', resourceType: 'PatientDocument', resourceId: doc.id });
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <FolderOpen className="w-5 h-5 text-blue-600" />
          <h3 className="text-lg font-semibold">Documents</h3>
          <Badge variant="outline">{documents.length}</Badge>
        </div>
        {canEdit && (
          <Button onClick={() => setShowUploadModal(true)}>
            <Upload className="w-4 h-4 mr-2" />
            Ajouter un document
          </Button>
        )}
      </div>

      {/* Barre de recherche et filtres */}
      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-[16rem] flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Rechercher un document..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex gap-2 flex-wrap">
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="w-[180px]">
              <Filter className="w-4 h-4 mr-2" />
              <SelectValue placeholder="Type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous les types</SelectItem>
              {Object.entries(DOCUMENT_TYPES).map(([key, { label }]) => (
                <SelectItem key={key} value={key}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {showLinkToConsultation && (
            <Select value={filterLinked} onValueChange={setFilterLinked}>
              <SelectTrigger className="w-[160px]">
                <Link2 className="w-4 h-4 mr-2" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous</SelectItem>
                <SelectItem value="linked">Liés</SelectItem>
                <SelectItem value="unlinked">Non liés</SelectItem>
              </SelectContent>
            </Select>
          )}
          <div className="flex border rounded-md">
            <Button
              variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
              size="icon"
              onClick={() => setViewMode('grid')}
              aria-label="Affichage en grille"
              title="Grille"
              className="rounded-r-none"
            >
              <Grid3X3 className="w-4 h-4" />
            </Button>
            <Button
              variant={viewMode === 'list' ? 'secondary' : 'ghost'}
              size="icon"
              onClick={() => setViewMode('list')}
              aria-label="Affichage en liste"
              title="Liste"
              className="rounded-l-none"
            >
              <List className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Contenu */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      ) : isError ? (
        <p className="text-sm text-red-600 text-center py-12">Impossible de charger les documents.</p>
      ) : filteredDocuments.length === 0 ? (
        <div className="text-center py-12 border-2 border-dashed rounded-lg">
          <FolderOpen className="w-12 h-12 mx-auto mb-3 text-muted-foreground opacity-50" />
          <p className="text-muted-foreground">
            {documents.length > 0
              ? 'Aucun document ne correspond aux critères' 
              : 'Aucun document pour ce patient'}
          </p>
          {canEdit && documents.length === 0 && (
            <Button variant="outline" className="mt-4" onClick={() => setShowUploadModal(true)}>
              <Upload className="w-4 h-4 mr-2" />
              Ajouter le premier document
            </Button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {filteredDocuments.map(doc => (
            <DocumentGridCard
              key={doc.id}
              document={doc}
              consultationLabel={getConsultationLabel(doc.consultation_id)}
              onPreview={() => handlePreview(doc)}
              onOpen={() => handleOpen(doc)}
              onArchive={canEdit ? () => setArchivingDoc(doc) : null}
              onLink={canEdit && showLinkToConsultation ? () => setLinkingDoc(doc) : null}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {filteredDocuments.map(doc => (
            <DocumentListItem
              key={doc.id}
              document={doc}
              consultationLabel={getConsultationLabel(doc.consultation_id)}
              onPreview={() => handlePreview(doc)}
              onOpen={() => handleOpen(doc)}
              onArchive={canEdit ? () => setArchivingDoc(doc) : null}
              onLink={canEdit && showLinkToConsultation ? () => setLinkingDoc(doc) : null}
            />
          ))}
        </div>
      )}

      {/* Modal d'upload */}
      <UploadDocumentModal
        isOpen={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        patientId={patient.id}
        consultationId={consultationId}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['patientDocuments'] });
          setShowUploadModal(false);
        }}
      />

      {/* Modal de prévisualisation */}
      <DocumentPreviewModal
        document={previewDoc}
        isOpen={!!previewDoc}
        onClose={() => setPreviewDoc(null)}
        onOpen={() => handleOpen(previewDoc)}
        consultationLabel={previewDoc ? getConsultationLabel(previewDoc.consultation_id) : null}
      />

      <ArchiveDialog
        title={archivingDoc && (archivingDoc.title || archivingDoc.file_name || 'Document')}
        userEmail={currentUser?.email}
        isPending={archiveMutation.isPending}
        onConfirm={(fields) => archiveMutation.mutate({ doc: archivingDoc, fields })}
        onClose={() => setArchivingDoc(null)}
      />

      {/* Modal de liaison à une consultation */}
      {linkingDoc && (
        <Dialog open={!!linkingDoc} onOpenChange={() => setLinkingDoc(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Link2 className="w-5 h-5 text-blue-600" />
                Lier à une consultation
              </DialogTitle>
            </DialogHeader>
            <div className="py-4">
              <p className="text-sm text-muted-foreground mb-4">
                Sélectionnez la consultation à laquelle associer ce document :
              </p>
              <p className="font-medium mb-4">{linkingDoc.title || linkingDoc.file_name}</p>
              
              <div className="space-y-2 max-h-[300px] overflow-y-auto">
                {consultations.length === 0 ? (
                  <p className="text-center text-muted-foreground py-4">
                    Aucune consultation pour ce patient
                  </p>
                ) : (
                  consultations.map(consult => (
                    <button
                      key={consult.id}
                      onClick={() => linkMutation.mutate({ docId: linkingDoc.id, consultId: consult.id })}
                      disabled={linkMutation.isPending}
                      className={`w-full p-3 text-left rounded-lg border transition-colors ${
                        linkingDoc.consultation_id === consult.id 
                          ? 'border-blue-500 bg-blue-50' 
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <p className="font-medium">
                        {formatFirstDate([consult.date_consultation], 'dd MMMM yyyy')}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {consult.motif || 'Consultation'}
                      </p>
                    </button>
                  ))
                )}
              </div>

              {linkingDoc.consultation_id && (
                <Button
                  variant="outline"
                  className="w-full mt-4"
                  onClick={() => linkMutation.mutate({ docId: linkingDoc.id, consultId: null })}
                >
                  Retirer la liaison
                </Button>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function DocumentGridCard({ document, consultationLabel, onPreview, onOpen, onArchive, onLink }) {
  const typeConfig = DOCUMENT_TYPES[document.document_type] || DOCUMENT_TYPES.autre;
  const TypeIcon = typeConfig.icon;

  return (
    <Card className="group transition-shadow cursor-pointer" onClick={onPreview}>
      <div className="aspect-square relative bg-slate-100 rounded-t-lg overflow-hidden">
        {isImageFile(document.file_type) ? (
          <PrivateImage
            file={document}
            alt={document.title || document.file_name}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <TypeIcon className="w-16 h-16 text-slate-400" />
          </div>
        )}
        {document.is_confidential && (
          <div className="absolute top-2 left-2">
            <Badge variant="destructive" className="text-xs">
              <Lock className="w-3 h-3 mr-1" />
              Confidentiel
            </Badge>
          </div>
        )}
        <div className="absolute top-2 right-2 md:opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
          <DropdownMenu>
            <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
              <Button size="icon" variant="secondary" aria-label="Actions du document">
                <MoreVertical className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onPreview(); }}>
                <Eye className="w-4 h-4 mr-2" /> Aperçu
              </DropdownMenuItem>
              <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onOpen(); }}>
                <ExternalLink className="w-4 h-4 mr-2" /> Ouvrir le fichier
              </DropdownMenuItem>
              {onLink && (
                <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onLink(); }}>
                  <Link2 className="w-4 h-4 mr-2" /> Lier à consultation
                </DropdownMenuItem>
              )}
              {onArchive && (
                <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onArchive(); }}>
                  <Archive className="w-4 h-4 mr-2" /> Archiver
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <CardContent className="p-3">
        <div className="flex items-center gap-1 mb-2 flex-wrap">
          <Badge className={`${typeConfig.color} text-xs`}>
            {typeConfig.label}
          </Badge>
          {consultationLabel && (
            <Badge variant="outline" className="text-xs">
              <Link2 className="w-3 h-3 mr-1" />
              Lié
            </Badge>
          )}
        </div>
        <p className="font-medium text-sm truncate">
          {document.title || document.file_name}
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          {formatFirstDate([document.document_date, document.created_date], 'dd MMM yyyy')}
        </p>
        {document.tags?.length > 0 && (
          <div className="flex gap-1 mt-2 flex-wrap">
            {document.tags.slice(0, 2).map((tag, i) => (
              <Badge key={i} variant="outline" className="text-xs py-0">
                {tag}
              </Badge>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DocumentListItem({ document, consultationLabel, onPreview, onOpen, onArchive, onLink }) {
  const typeConfig = DOCUMENT_TYPES[document.document_type] || DOCUMENT_TYPES.autre;
  const TypeIcon = typeConfig.icon;

  return (
    <div 
      className="flex items-center gap-4 p-3 bg-slate-50 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
      onClick={onPreview}
    >
      <div className={`p-3 rounded-lg ${typeConfig.color}`}>
        <TypeIcon className="w-5 h-5" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <p className="font-medium truncate">{document.title || document.file_name}</p>
          {document.is_confidential && (
            <Lock className="w-4 h-4 text-red-500 flex-shrink-0" />
          )}
        </div>
        <div className="flex items-center gap-3 text-sm text-muted-foreground mt-1 flex-wrap">
          <Badge variant="outline" className="text-xs">{typeConfig.label}</Badge>
          <span className="flex items-center gap-1">
            <Calendar className="w-3 h-3" />
            {formatFirstDate([document.document_date, document.created_date], 'dd/MM/yyyy')}
          </span>
          {document.file_size > 0 && <span>{formatFileSize(document.file_size)}</span>}
          {consultationLabel && (
            <span className="flex items-center gap-1 text-blue-600">
              <Link2 className="w-3 h-3" />
              {consultationLabel}
            </span>
          )}
        </div>
        {document.description && (
          <p className="text-xs text-muted-foreground mt-1 truncate">{document.description}</p>
        )}
        {document.tags?.length > 0 && (
          <div className="flex gap-1 mt-1 flex-wrap">
            {document.tags.map((tag, i) => (
              <Badge key={i} variant="outline" className="text-xs py-0">
                <Tag className="w-3 h-3 mr-1" />
                {tag}
              </Badge>
            ))}
          </div>
        )}
      </div>
      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        {onLink && (
          <Button size="icon" variant="ghost" onClick={onLink} title="Lier à une consultation" aria-label="Lier à une consultation">
            <Link2 className="w-4 h-4" />
          </Button>
        )}
        <Button size="icon" variant="ghost" onClick={onOpen} title="Ouvrir le fichier" aria-label="Ouvrir le fichier">
          <ExternalLink className="w-4 h-4" />
        </Button>
        {onArchive && (
          <Button size="icon" variant="ghost" onClick={onArchive} title="Archiver" aria-label="Archiver">
            <Archive className="w-4 h-4" />
          </Button>
        )}
      </div>
    </div>
  );
}

function UploadDocumentModal({ isOpen, onClose, patientId, consultationId, onSuccess }) {
  const [isUploading, setIsUploading] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [formData, setFormData] = useState({
    document_type: 'autre',
    title: '',
    description: '',
    document_date: format(new Date(), 'yyyy-MM-dd'),
    tags: '',
    is_confidential: false
  });

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > MAX_FILE_SIZE) {
        toast.error('Le fichier ne doit pas dépasser 10 Mo');
        e.target.value = '';
        return;
      }
      setSelectedFile(file);
      if (!formData.title) {
        setFormData(prev => ({ ...prev, title: file.name.replace(/\.[^/.]+$/, '') }));
      }
    }
  };

  const handleUpload = async () => {
    if (!selectedFile) {
      toast.error('Veuillez sélectionner un fichier');
      return;
    }

    setIsUploading(true);
    try {
      const file_uri = await uploadPrivateFile(selectedFile);

      // Créer le document
      const user = await base44.auth.me();
      const tags = formData.tags 
        ? formData.tags.split(',').map(t => t.trim()).filter(t => t)
        : [];

      await base44.entities.PatientDocument.create({
        patient_id: patientId,
        consultation_id: consultationId || undefined,
        file_uri,
        file_name: selectedFile.name,
        file_type: selectedFile.type,
        file_size: selectedFile.size,
        document_type: formData.document_type,
        title: formData.title || selectedFile.name,
        description: formData.description,
        ...(formData.document_date && { document_date: formData.document_date }),
        tags: tags.length > 0 ? tags : undefined,
        is_confidential: formData.is_confidential,
        medecin_email: user?.email,
        source: 'upload'
      });

      toast.success('Document ajouté');
      setSelectedFile(null);
      setFormData({
        document_type: 'autre',
        title: '',
        description: '',
        document_date: format(new Date(), 'yyyy-MM-dd'),
        tags: '',
        is_confidential: false
      });
      onSuccess();
    } catch (error) {
      console.error('Ajout du document :', error);
      toast.error("Le document n'a pas été ajouté. Réessayez.");
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !isUploading && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="w-5 h-5 text-blue-600" />
            Ajouter un document
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Zone de drop */}
          <div className="border-2 border-dashed rounded-lg p-6 text-center">
            {selectedFile ? (
              <div className="flex items-center justify-between gap-3 bg-slate-50 p-3 rounded">
                <div className="flex items-center gap-3">
                  {isImageFile(selectedFile.type) ? (
                    <Image className="w-8 h-8 text-blue-600" />
                  ) : (
                    <FileIcon className="w-8 h-8 text-slate-600" />
                  )}
                  <div className="text-left">
                    <p className="font-medium text-sm truncate max-w-[200px]">{selectedFile.name}</p>
                    <p className="text-xs text-muted-foreground">{formatFileSize(selectedFile.size)}</p>
                  </div>
                </div>
                <Button size="icon" variant="ghost" onClick={() => setSelectedFile(null)} aria-label="Retirer le fichier">
                  <X className="w-4 h-4" />
                </Button>
              </div>
            ) : (
              <label className="cursor-pointer">
                <Upload className="w-10 h-10 mx-auto mb-2 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  Cliquez pour sélectionner un fichier
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  PDF, images (max 10 Mo)
                </p>
                <input
                  type="file"
                  className="hidden"
                  accept=".pdf,.jpg,.jpeg,.png,.gif,.webp"
                  onChange={handleFileChange}
                />
              </label>
            )}
          </div>

          {/* Type de document */}
          <div className="space-y-2">
            <Label>Type de document</Label>
            <Select
              value={formData.document_type}
              onValueChange={(val) => setFormData({ ...formData, document_type: val })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(DOCUMENT_TYPES).map(([key, { label }]) => (
                  <SelectItem key={key} value={key}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Titre */}
          <div className="space-y-2">
            <Label>Titre</Label>
            <Input
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              placeholder="Titre du document"
            />
          </div>

          {/* Date */}
          <div className="space-y-2">
            <Label>Date du document</Label>
            <Input
              type="date"
              value={formData.document_date}
              onChange={(e) => setFormData({ ...formData, document_date: e.target.value })}
            />
          </div>

          {/* Description */}
          <div className="space-y-2">
            <Label>Description (optionnelle)</Label>
            <Textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Description ou notes..."
              rows={2}
            />
          </div>

          {/* Tags */}
          <div className="space-y-2">
            <Label>Tags (optionnels, séparés par des virgules)</Label>
            <Input
              value={formData.tags || ''}
              onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
              placeholder="Ex: urgent, suivi, contrôle..."
            />
          </div>

          {/* Confidentiel */}
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="confidential"
              checked={formData.is_confidential || false}
              onChange={(e) => setFormData({ ...formData, is_confidential: e.target.checked })}
              className="rounded border-gray-300"
            />
            <Label htmlFor="confidential" className="flex items-center gap-2 cursor-pointer">
              <Lock className="w-4 h-4 text-red-500" />
              Document confidentiel
            </Label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button onClick={handleUpload} disabled={!selectedFile || isUploading}>
            {isUploading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Ajouter
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DocumentPreviewModal({ document, isOpen, onClose, onOpen, consultationLabel }) {
  const { data: pdfUrl, isError } = useFileUrl(isPdfFile(document?.file_type) ? document : null);
  if (!document) return null;

  const typeConfig = DOCUMENT_TYPES[document.document_type] || DOCUMENT_TYPES.autre;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Badge className={typeConfig.color}>{typeConfig.label}</Badge>
            {document.title || document.file_name}
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-auto py-4">
          {isImageFile(document.file_type) ? (
            <PrivateImage
              file={document}
              alt={document.title}
              className="max-w-full min-h-48 mx-auto rounded-lg"
            />
          ) : isPdfFile(document.file_type) && pdfUrl ? (
            <iframe
              src={pdfUrl}
              className="w-full h-[600px] rounded-lg border"
              title={document.title || document.file_name}
            />
          ) : isPdfFile(document.file_type) && !isError ? (
            <div className="flex justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="text-center py-12">
              <FileIcon className="w-16 h-16 mx-auto mb-4 text-muted-foreground" />
              <p className="text-muted-foreground mb-4">
                {isError ? "L'aperçu n'a pas pu être chargé." : 'Aperçu non disponible pour ce type de fichier.'}
              </p>
              <Button onClick={onOpen}>
                <ExternalLink className="w-4 h-4 mr-2" />
                Ouvrir le fichier
              </Button>
            </div>
          )}
        </div>

        {(document.description || consultationLabel || document.tags?.length > 0) && (
          <div className="border-t pt-4 space-y-2">
            {consultationLabel && (
              <div className="flex items-center gap-2 text-sm text-blue-600">
                <Link2 className="w-4 h-4" />
                <span>Lié à : {consultationLabel}</span>
              </div>
            )}
            {document.description && (
              <p className="text-sm text-muted-foreground">{document.description}</p>
            )}
            {document.tags?.length > 0 && (
              <div className="flex gap-1 flex-wrap">
                {document.tags.map((tag, i) => (
                  <Badge key={i} variant="outline" className="text-xs">
                    <Tag className="w-3 h-3 mr-1" />
                    {tag}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Fermer
          </Button>
          <Button onClick={onOpen}>
            <ExternalLink className="w-4 h-4 mr-2" />
            Ouvrir le fichier
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}