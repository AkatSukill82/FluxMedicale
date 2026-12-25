import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Search,
  Pill,
  Euro,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Info,
  FileText,
  RefreshCw,
  Plus,
  ShieldAlert,
  TrendingDown
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import ChapterIVRequestForm from '../chapterIV/ChapterIVRequestForm';
import { formatCents } from '@/lib/money';
import { LANG } from '@/i18n/language';

const formatPrice = (cents) => (Number.isFinite(cents) ? `${formatCents(cents)}` : 'Non disponible');

// Catégories de remboursement INAMI
const REIMBURSEMENT_CATEGORIES = {
  'A': { label: 'Cat. A - 100%', color: 'bg-green-600', description: 'Médicaments vitaux' },
  'B': { label: 'Cat. B - 75%', color: 'bg-blue-600', description: 'Médicaments importants' },
  'C': { label: 'Cat. C - 50%', color: 'bg-yellow-600', description: 'Médicaments utiles' },
  'Cs': { label: 'Cat. Cs - 40%', color: 'bg-orange-500', description: 'Médicaments de confort' },
  'Cx': { label: 'Cat. Cx - 20%', color: 'bg-red-500', description: 'Autres' }
};

// Sévérité des interactions
const INTERACTION_SEVERITY = {
  'MINOR': { label: 'Mineure', color: 'bg-yellow-100 text-yellow-800', icon: Info },
  'MODERATE': { label: 'Modérée', color: 'bg-orange-100 text-orange-800', icon: AlertTriangle },
  'MAJOR': { label: 'Majeure', color: 'bg-red-100 text-red-800', icon: ShieldAlert },
  'CONTRAINDICATED': { label: 'Contre-indiqué', color: 'bg-red-600 text-white', icon: XCircle }
};

export default function SAMv2Search({ onSelect, selectedMedications = [], patientStatus = 'normal', patient, whenEmpty = null }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedMed, setSelectedMed] = useState(null);
  const [showDetails, setShowDetails] = useState(false);
  const [showChapterIV, setShowChapterIV] = useState(false);
  const [chapterIVMed, setChapterIVMed] = useState(null);

  // Recherche SAM v2, après une courte pause dans la saisie
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const hasQuery = searchQuery.trim().length >= 2;
  const searchRequest = useQuery({
    queryKey: ['sam-search', debouncedQuery],
    queryFn: async () => {
      const response = await base44.functions.invoke('samV2Search', { action: 'search', query: debouncedQuery, lang: LANG });
      if (!Array.isArray(response.data?.results)) throw new Error(response.data?.error || 'Réponse invalide');
      return response.data;
    },
    enabled: debouncedQuery.length >= 2,
    retry: false
  });
  const isSearching = hasQuery && (searchRequest.isFetching || debouncedQuery !== searchQuery.trim());
  const searchResults = (hasQuery && searchRequest.data?.results) || [];

  // Détails médicament
  const detailsQuery = useQuery({
    queryKey: ['sam-details', selectedMed?.cnk],
    queryFn: async () => {
      const response = await base44.functions.invoke('samV2Search', { action: 'details', cnk: selectedMed.cnk, lang: LANG });
      return response.data;
    },
    enabled: !!selectedMed?.cnk && showDetails
  });

  // Alternatives génériques
  const alternativesQuery = useQuery({
    queryKey: ['sam-alternatives', selectedMed?.cnk],
    queryFn: async () => {
      const response = await base44.functions.invoke('samV2Search', { action: 'alternatives', cnk: selectedMed.cnk, lang: LANG });
      return response.data;
    },
    enabled: !!selectedMed?.cnk && showDetails
  });


  const handleSelectMedication = (med) => {
    setSelectedMed(med);
    setShowDetails(true);
  };

  const handleAddToPresciption = (med) => {
    // Vérifier si Chapitre IV requis
    if (med.chapter_iv?.required && !patient) {
      toast.warning('Médicament du Chapitre IV : la demande devra être faite depuis le dossier du patient');
    } else if (med.chapter_iv?.required) {
      setChapterIVMed(med);
      setShowChapterIV(true);
      return;
    }
    
    if (onSelect) {
      onSelect({
        ...med,
        source: 'sam_v2'
      });
    }
    setShowDetails(false);
    setSearchQuery('');
  };

  /** Absent de la liste : le médecin prescrit quand même ce qu'il a tapé. */
  const typedName = searchQuery.trim();
  const canAddTyped = hasQuery && !isSearching && (searchResults.length === 0 || searchRequest.data?.source === 'fallback')
    && !searchResults.some((med) => med.product_name?.toLowerCase() === typedName.toLowerCase());
  const addTyped = () => {
    onSelect?.({ product_name: typedName, source: 'manual' });
    setSearchQuery('');
  };

  const isChosen = (med) => selectedMedications.some((m) => (med.cnk ? m.cnk === med.cnk : (m.product_name || m.nom_produit || m.name) === med.product_name));
  /** Entrée ajoute le premier résultat, jamais une liste encore en train de changer. */
  const firstResult = isSearching ? null : searchResults.find((med) => !isChosen(med));
  const onKeyDown = (event) => {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (firstResult) handleAddToPresciption(firstResult);
    else if (canAddTyped) addTyped();
  };

  const handleChapterIVSuccess = (result) => {
    // Ajouter le médicament après demande Chapitre IV
    if (onSelect && chapterIVMed) {
      onSelect({
        ...chapterIVMed,
        source: 'sam_v2',
        chapter_iv_request_id: result.id,
        chapter_iv_reference: result.mycarenet_reference
      });
    }
    setShowChapterIV(false);
    setChapterIVMed(null);
    setShowDetails(false);
    setSearchQuery('');
  };

  return (
    <div className="space-y-4">
      {/* Barre de recherche */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
        <Input
          aria-label="Rechercher un médicament"
          placeholder="Rechercher un médicament (nom, DCI, CNK)..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={onKeyDown}
          className="pl-10 h-12 text-lg"
        />
        {isSearching && (
          <RefreshCw className="absolute right-3 top-1/2 transform -translate-y-1/2 text-blue-500 w-5 h-5 animate-spin" />
        )}
      </div>

      {!hasQuery && whenEmpty}

      {searchResults.length > 0 && searchRequest.data?.source === 'fallback' && (
        <Alert className="border-orange-300 bg-orange-50">
          <AlertTriangle className="w-4 h-4 text-orange-600" />
          <AlertDescription className="text-orange-900">
            Référentiel SAM indisponible ou sans résultat : liste interne réduite. Codes CNK, prix et remboursement à vérifier.
          </AlertDescription>
        </Alert>
      )}

      {/* Résultats de recherche */}
      {searchResults.length > 0 && (
        <div className="border rounded-lg divide-y max-h-96 overflow-y-auto">
          {searchResults.map((med) => (
            <MedicationResultCard
              key={med.cnk || med.sam_id}
              medication={med}
              patientStatus={patientStatus}
              onSelect={() => handleSelectMedication(med)}
              onQuickAdd={() => handleAddToPresciption(med)}
              isSelected={isChosen(med)}
              isFirst={med === firstResult}
            />
          ))}
        </div>
      )}

      {/* Message si pas de résultats */}
      {hasQuery && !isSearching && searchRequest.isError && (
        <Alert variant="destructive">
          <AlertTriangle className="w-4 h-4" />
          <AlertDescription className="flex items-center justify-between gap-2">
            La recherche a échoué : ce n'est pas une absence de résultat.
            <Button variant="outline" size="sm" onClick={() => searchRequest.refetch()}>Réessayer</Button>
          </AlertDescription>
        </Alert>
      )}
      {hasQuery && !isSearching && !searchRequest.isError && searchResults.length === 0 && (
        <Alert>
          <Info className="w-4 h-4" />
          <AlertDescription>
            {searchRequest.data?.source === 'fallback'
              ? `« ${typedName} » n'est pas dans la liste interne, et le référentiel officiel SAM ne répond pas. Vérifiez l'orthographe : ce nom sera imprimé tel quel.`
              : `Aucun médicament trouvé pour « ${typedName} ». Vérifiez l'orthographe ou essayez le nom DCI.`}
          </AlertDescription>
        </Alert>
      )}
      {canAddTyped && (
        <Button type="button" variant="outline" className="h-auto min-h-10 max-w-full whitespace-normal break-words py-2 text-left" onClick={addTyped}>
          <Plus /> Ajouter « {typedName} » tel quel
        </Button>
      )}

      {/* Modal détails */}
      <Dialog open={showDetails} onOpenChange={setShowDetails}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pill className="w-5 h-5 text-purple-600" />
              {selectedMed?.product_name}
            </DialogTitle>
          </DialogHeader>

          {selectedMed && (
            <MedicationDetails
              medication={selectedMed}
              details={detailsQuery.data?.medication}
              alternatives={alternativesQuery.data?.alternatives}
              alternativesFailed={alternativesQuery.isError || alternativesQuery.data?.status === 'unavailable' || !selectedMed.cnk}
              detailsFailed={detailsQuery.isError || !selectedMed.cnk}
              isLoading={detailsQuery.isLoading}
              patientStatus={patientStatus}
              onAddToPrescription={handleAddToPresciption}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Chapitre IV */}
      {showChapterIV && chapterIVMed && patient && (
        <ChapterIVRequestForm
          isOpen={showChapterIV}
          onClose={() => {
            setShowChapterIV(false);
            setChapterIVMed(null);
          }}
          patient={patient}
          medication={chapterIVMed}
          onSuccess={handleChapterIVSuccess}
        />
      )}
    </div>
  );
}

// Carte résultat médicament
function MedicationResultCard({ medication, patientStatus, onSelect, onQuickAdd, isSelected, isFirst }) {
  const reimbursement = medication.reimbursement;
  const category = reimbursement?.category;
  const categoryInfo = REIMBURSEMENT_CATEGORIES[category];

  return (
    <div 
      className={`p-4 hover:bg-slate-50 cursor-pointer transition-colors ${isSelected ? 'bg-blue-50 border-l-4 border-blue-500' : ''}`}
      onClick={onSelect}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h4 className="font-semibold text-slate-900 truncate">{medication.product_name}</h4>
            {medication.availability?.status && medication.availability.status !== 'available' && (
              <Badge variant="destructive" className="text-xs">Indisponible</Badge>
            )}
          </div>
          
          <p className="text-sm text-slate-600 mb-2">
            {medication.substance_name && <span className="font-medium">{medication.substance_name}</span>}
            {medication.strength && <span> • {medication.strength}{medication.unit}</span>}
            {medication.form && <span> • {medication.form}</span>}
          </p>

          <div className="flex flex-wrap gap-2">
            {medication.cnk && (
              <Badge variant="outline" className="text-xs font-mono">CNK: {medication.cnk}</Badge>
            )}
            {medication.atc_code && (
              <Badge variant="outline" className="text-xs font-mono">ATC: {medication.atc_code}</Badge>
            )}
            {categoryInfo && (
              <Badge className={`text-xs ${categoryInfo.color}`}>{categoryInfo.label}</Badge>
            )}
            {medication.chapter_iv?.required && (
              <Badge className="bg-purple-600 text-xs">Chapitre IV</Badge>
            )}
          </div>
        </div>

        <div className="text-right flex-shrink-0">
          {Number.isFinite(reimbursement?.public_price) && (
            <div className="mb-2">
              <p className="text-lg font-bold text-slate-900">
                {formatPrice(reimbursement.public_price)}
              </p>
              {Number.isFinite(reimbursement.patient_share) && (
                <p className="text-xs text-slate-500">
                  Part patient: {formatPrice(reimbursement.patient_share)}
                </p>
              )}
            </div>
          )}
          
          <Button 
            size="sm" 
            onClick={(e) => { e.stopPropagation(); onQuickAdd(); }}
            disabled={isSelected}
            className="gap-1"
          >
            <Plus className="w-4 h-4" />
            {isSelected ? 'Ajouté' : 'Ajouter'}
          </Button>
          {isFirst && <p className="mt-1 text-center text-xs text-muted-foreground [@media(pointer:coarse)]:hidden">ou touche Entrée</p>}
        </div>
      </div>
    </div>
  );
}

// Détails complets du médicament
function MedicationDetails({ medication, details, detailsFailed, alternatives, alternativesFailed, isLoading, patientStatus, onAddToPrescription }) {
  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  // Le détail complète le résultat de recherche sans effacer ce qu'il ne
  // renvoie pas, notamment l'obligation d'une demande Chapitre IV.
  const med = {
    ...medication,
    ...Object.fromEntries(Object.entries(details || {}).filter(([, value]) => value !== undefined && value !== null))
  };
  const category = REIMBURSEMENT_CATEGORIES[med.pricing?.category || med.reimbursement?.category];

  return (
    <Tabs defaultValue="info" className="w-full">
      <TabsList>
        <TabsTrigger value="info">Informations</TabsTrigger>
        <TabsTrigger value="pricing">Prix & Remboursement</TabsTrigger>
        <TabsTrigger value="alternatives">Alternatives</TabsTrigger>
        <TabsTrigger value="interactions">Interactions</TabsTrigger>
      </TabsList>

      <TabsContent value="info" className="mt-4 space-y-4">
        <Card>
          <CardContent className="p-4 space-y-3">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-slate-500">Substance active (DCI)</p>
                <p className="font-medium">{med.substance_name || '-'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Code ATC</p>
                <p className="font-mono">{med.atc_code || '-'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Forme galénique</p>
                <p>{med.form || '-'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Voie d'administration</p>
                <p>{med.route || '-'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Dosage</p>
                <p>{med.strength ? `${med.strength}${med.unit || ''}` : '-'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Conditionnement</p>
                <p>{med.package_size || '-'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Fabricant</p>
                <p>{med.manufacturer || '-'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">CNK</p>
                <p className="font-mono">{med.cnk || '-'}</p>
              </div>
            </div>

            {/* Disponibilité */}
            {med.availability?.status && (
              <div className={`p-3 rounded-lg ${
                med.availability.status === 'available' 
                  ? 'bg-green-50 border border-green-200' 
                  : 'bg-red-50 border border-red-200'
              }`}>
                <div className="flex items-center gap-2">
                  {med.availability.status === 'available' ? (
                    <CheckCircle className="w-5 h-5 text-green-600" />
                  ) : (
                    <XCircle className="w-5 h-5 text-red-600" />
                  )}
                  <span className="font-medium">
                    {med.availability.status === 'available' ? 'Disponible' : 'Indisponible'}
                  </span>
                </div>
                {med.availability.reason && (
                  <p className="text-sm mt-1">{med.availability.reason}</p>
                )}
                {med.availability.expected_date && (
                  <p className="text-sm mt-1">Retour prévu: {med.availability.expected_date}</p>
                )}
              </div>
            )}

            {/* Documents */}
            {med.documents && (
              <div className="flex gap-2 pt-3 border-t">
                {med.documents.spc_url && (
                  <Button variant="outline" size="sm" asChild>
                    <a href={med.documents.spc_url} target="_blank" rel="noopener noreferrer">
                      <FileText className="w-4 h-4 mr-1" />
                      RCP
                    </a>
                  </Button>
                )}
                {med.documents.pil_url && (
                  <Button variant="outline" size="sm" asChild>
                    <a href={med.documents.pil_url} target="_blank" rel="noopener noreferrer">
                      <FileText className="w-4 h-4 mr-1" />
                      Notice
                    </a>
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Button className="w-full" size="lg" onClick={() => onAddToPrescription(med)}>
          <Plus className="w-5 h-5 mr-2" />
          Ajouter à la prescription
        </Button>
      </TabsContent>

      <TabsContent value="pricing" className="mt-4 space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Euro className="w-5 h-5" />
              Prix et remboursement INAMI
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {med.pricing || med.reimbursement ? (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 bg-slate-50 rounded-lg">
                    <p className="text-sm text-slate-500">Prix public</p>
                    <p className="text-2xl font-bold">
                      {formatPrice(med.pricing?.public_price ?? med.reimbursement?.public_price)}
                    </p>
                  </div>
                  <div className="p-4 bg-blue-50 rounded-lg">
                    <p className="text-sm text-blue-600">Base de remboursement</p>
                    <p className="text-2xl font-bold text-blue-700">
                      {formatPrice(med.pricing?.reimbursement_basis ?? med.reimbursement?.basis)}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="font-medium">Part patient selon statut:</h4>
                  <div className="grid grid-cols-3 gap-2">
                    <div className={`p-3 rounded-lg ${patientStatus === 'normal' ? 'bg-green-100 ring-2 ring-green-500' : 'bg-slate-50'}`}>
                      <p className="text-xs text-slate-500">Normal</p>
                      <p className="font-bold">
                        {formatPrice(med.pricing?.patient_share_normal ?? med.reimbursement?.patient_share)}
                      </p>
                    </div>
                    <div className={`p-3 rounded-lg ${patientStatus === 'bim' ? 'bg-green-100 ring-2 ring-green-500' : 'bg-slate-50'}`}>
                      <p className="text-xs text-slate-500">BIM</p>
                      <p className="font-bold">
                        {formatPrice(med.pricing?.patient_share_bim)}
                      </p>
                    </div>
                    <div className={`p-3 rounded-lg ${patientStatus === 'omnio' ? 'bg-green-100 ring-2 ring-green-500' : 'bg-slate-50'}`}>
                      <p className="text-xs text-slate-500">OMNIO</p>
                      <p className="font-bold">
                        {formatPrice(med.pricing?.patient_share_omnio)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Catégorie */}
                {category && (
                  <div className="p-3 bg-slate-50 rounded-lg">
                    <p className="text-sm text-slate-500 mb-1">Catégorie de remboursement</p>
                    <Badge className={category.color}>{category.label}</Badge>
                    <p className="text-sm mt-1">{category.description}</p>
                  </div>
                )}

                {/* Chapitre IV */}
                {(med.chapter_iv?.required || med.pricing?.chapter_iv) && (
                  <Alert className="bg-purple-50 border-purple-200">
                    <AlertTriangle className="w-4 h-4 text-purple-600" />
                    <AlertDescription className="text-purple-900">
                      <strong>Chapitre IV requis</strong>
                      <p className="text-sm mt-1">
                        Ce médicament nécessite une autorisation préalable de la mutuelle.
                        {med.chapter_iv?.paragraph && ` Paragraphe: ${med.chapter_iv.paragraph}`}
                      </p>
                    </AlertDescription>
                  </Alert>
                )}
              </>
            ) : (
              <p className="text-slate-500 text-center py-4">
                Informations de remboursement non disponibles
              </p>
            )}
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="alternatives" className="mt-4 space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingDown className="w-5 h-5 text-green-600" />
              Alternatives génériques & biosimilaires
            </CardTitle>
          </CardHeader>
          <CardContent>
            {alternatives && alternatives.length > 0 ? (
              <div className="space-y-2">
                {alternatives.map((alt, idx) => (
                  <div 
                    key={idx}
                    className="p-3 border rounded-lg hover:bg-slate-50 cursor-pointer flex items-center justify-between"
                    onClick={() => onAddToPrescription({
                      // Même substance : nécessaire au contrôle des interactions et du Chapitre IV
                      substance_name: med.substance_name,
                      atc_code: med.atc_code,
                      form: med.form,
                      chapter_iv: med.chapter_iv,
                      ...alt
                    })}
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="font-medium">{alt.product_name}</p>
                        {alt.is_generic && <Badge className="bg-green-600 text-xs">Générique</Badge>}
                        {alt.is_biosimilar && <Badge className="bg-blue-600 text-xs">Biosimilaire</Badge>}
                        {alt.is_cheapest && <Badge className="bg-yellow-500 text-xs">Moins cher</Badge>}
                      </div>
                      <p className="text-sm text-slate-500">{alt.manufacturer}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold">{formatPrice(alt.public_price)}</p>
                      {alt.savings > 0 && (
                        <p className="text-xs text-green-600">-{formatPrice(alt.savings)}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-slate-500 text-center py-4">
                {alternativesFailed
                  ? "Les alternatives n'ont pas pu être vérifiées"
                  : 'Aucune alternative générique référencée'}
              </p>
            )}
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="interactions" className="mt-4 space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-red-600" />
              Interactions médicamenteuses
            </CardTitle>
          </CardHeader>
          <CardContent>
            {med.interactions && med.interactions.length > 0 ? (
              <div className="space-y-2">
                {med.interactions.map((int, idx) => {
                  const severityInfo = INTERACTION_SEVERITY[int.severity] || INTERACTION_SEVERITY.MINOR;
                  const Icon = severityInfo.icon;
                  
                  return (
                    <div key={idx} className={`p-3 rounded-lg ${severityInfo.color}`}>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-1">
                        <Icon className="w-4 h-4" />
                        <span className="font-medium">{int.drug_name}</span>
                        <Badge variant="outline" className="text-xs">{severityInfo.label}</Badge>
                      </div>
                      <p className="text-sm">{int.description}</p>
                      {int.recommendation && (
                        <p className="text-sm mt-1 font-medium">{int.recommendation}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-slate-500 text-center py-4">
                {detailsFailed || !details?.interactions
                  ? "Les interactions n'ont pas pu être vérifiées pour ce médicament."
                  : "Aucune interaction référencée dans SAM. Vérifiez l'ensemble du traitement du patient."}
              </p>
            )}
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}