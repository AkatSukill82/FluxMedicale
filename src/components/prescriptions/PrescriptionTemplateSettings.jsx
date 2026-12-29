import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { 
  Settings, 
  Save, 
  Loader2,
  Palette,
  FileText
} from 'lucide-react';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';
import { paperName } from '@/lib/names';
import { createPageUrl } from '@/utils';

const TEMPLATE_FIELDS = [
  'cabinet_name', 'header_text', 'address', 'phone', 'email', 'footer_text', 'primary_color', 'show_qr_code'
];

export default function PrescriptionTemplateSettings({ onClose }) {
  const queryClient = useQueryClient();

  const { data: currentUser } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me()
  });

  const { data: template, isLoading } = useQuery({
    queryKey: ['prescriptionTemplate', currentUser?.email],
    queryFn: async () => {
      const templates = await base44.entities.PrescriptionTemplate.filter({
        medecin_email: currentUser.email
      });
      return templates[0] || {
        medecin_email: currentUser.email,
        primary_color: '#4B3388',
        show_qr_code: true
      };
    },
    enabled: !!currentUser?.email
  });

  const [formData, setFormData] = useState({});

  React.useEffect(() => {
    if (template) {
      setFormData(template);
    }
  }, [template]);

  const saveMutation = useMutation({
    mutationFn: async (data) => {
      // Uniquement les champs du modèle : ni id, ni dates système
      const fields = Object.fromEntries(
        TEMPLATE_FIELDS
          .filter(key => data[key] !== undefined && data[key] !== null)
          // Une chaîne vide n'est pas une adresse e-mail valide pour le schéma
          .filter(key => data[key] !== '' || key !== 'email')
          .map(key => [key, data[key]])
      );
      if (template?.id) {
        await base44.entities.PrescriptionTemplate.update(template.id, fields);
      } else {
        await base44.entities.PrescriptionTemplate.create({ ...fields, medecin_email: currentUser.email });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['prescriptionTemplate'] });
      toast.success('Modèle sauvegardé');
      onClose?.();
    },
    onError: (error) => {
      toast.error("Le modèle n'a pas été enregistré", { description: plainError(error) });
    }
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Settings className="w-5 h-5" />
          Personnaliser le modèle d'ordonnance
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Informations Cabinet */}
        <div className="space-y-4">
          <h3 className="font-semibold text-sm flex items-center gap-2">
            <FileText className="w-4 h-4" />
            Informations du cabinet
          </h3>
          
          <div className="space-y-2">
            <Label>Nom du cabinet</Label>
            <Input
              value={formData.cabinet_name || ''}
              onChange={(e) => setFormData({ ...formData, cabinet_name: e.target.value })}
              placeholder={paperName(currentUser)}
            />
          </div>

          <div className="space-y-2">
            <Label>Adresse</Label>
            <Input
              value={formData.address || ''}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              placeholder="123 Rue de la Santé, 1000 Bruxelles"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Téléphone</Label>
              <Input
                value={formData.phone || ''}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="+32 2 123 45 67"
              />
            </div>
            
            <div className="space-y-2">
              <Label>Email</Label>
              <Input
                type="email"
                value={formData.email || ''}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="contact@cabinet.be"
              />
            </div>
          </div>
        </div>

        <p className="rounded-xl bg-secondary px-4 py-3 text-sm">
          Votre nom, votre logo et votre signature se règlent une fois pour tous vos papiers. <Link to={createPageUrl('ProfilMedecin?onglet=profil')} className="font-medium underline">Ouvrir mon profil</Link>
        </p>

        {/* Personnalisation visuelle */}
        <div className="space-y-4">
          <h3 className="font-semibold text-sm flex items-center gap-2">
            <Palette className="w-4 h-4" />
            Personnalisation visuelle
          </h3>
          
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Couleur principale</Label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={formData.primary_color || '#4B3388'}
                  onChange={(e) => setFormData({ ...formData, primary_color: e.target.value })}
                  className="w-10 h-10 rounded cursor-pointer"
                />
                <Input
                  value={formData.primary_color || '#4B3388'}
                  onChange={(e) => setFormData({ ...formData, primary_color: e.target.value })}
                  className="w-28"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Afficher QR code Recip-e</Label>
              <div className="pt-2">
                <Switch
                  checked={formData.show_qr_code !== false}
                  onCheckedChange={(checked) => setFormData({ ...formData, show_qr_code: checked })}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Textes personnalisés */}
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Texte d'en-tête (optionnel)</Label>
            <Textarea
              value={formData.header_text || ''}
              onChange={(e) => setFormData({ ...formData, header_text: e.target.value })}
              placeholder="Texte affiché sous le nom du cabinet..."
              rows={2}
            />
          </div>

          <div className="space-y-2">
            <Label>Texte de pied de page</Label>
            <Textarea
              value={formData.footer_text || ''}
              onChange={(e) => setFormData({ ...formData, footer_text: e.target.value })}
              placeholder="Ex: Consultations sur rendez-vous uniquement"
              rows={2}
            />
          </div>
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-2 pt-4 border-t">
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button 
            onClick={() => saveMutation.mutate(formData)}
            disabled={saveMutation.isPending || !currentUser?.email}
          >
            {saveMutation.isPending ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Save className="w-4 h-4 mr-2" />
            )}
            Sauvegarder
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}