import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Download, History, CheckCircle2, AlertTriangle, Loader2, RotateCcw } from 'lucide-react';
import { format } from 'date-fns';
import { dateLocale } from '@/i18n/dateLocale';
import { toast } from 'sonner';
import { openFile } from '@/lib/privateFiles';
import { fileOf } from '../documents/fileAddress';
import { formatCents } from '@/lib/money';

const statusConfig = {
  completed: { label: 'Terminé', color: 'bg-green-100 text-green-700', icon: CheckCircle2 },
  generating: { label: 'En cours', color: 'bg-blue-100 text-blue-700', icon: Loader2 },
  error: { label: 'Erreur', color: 'bg-red-100 text-red-700', icon: AlertTriangle },
};

export default function ExportHistoryList({ history, onReuse }) {
  if (history.length === 0) {
    return (
      <Card><CardContent className="py-8 text-center text-muted-foreground">
        <History className="w-8 h-8 mx-auto mb-2 opacity-30" />
        <p className="text-sm">Aucun export précédent</p>
      </CardContent></Card>
    );
  }

  return (
    <div className="space-y-2">
      {history.map(exp => {
        const status = statusConfig[exp.status] || statusConfig.completed;
        const StatusIcon = status.icon;
        return (
          <Card key={exp.id} className="hover:shadow-sm transition-shadow">
            <CardContent className="p-3 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <StatusIcon className={`w-5 h-5 ${exp.status === 'generating' ? 'animate-spin text-blue-500' : exp.status === 'error' ? 'text-red-500' : 'text-green-500'}`} />
                <div>
                  <p className="font-medium text-sm">{exp.export_type === 'EXCEL' ? 'Fichier Excel' : exp.export_type}</p>
                  <p className="text-xs text-muted-foreground">
                    {exp.period_start} → {exp.period_end} • {exp.invoice_count} facture(s) • {formatCents(exp.total_amount)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge className={status.color}>{status.label}</Badge>
                {exp.created_date && (
                  <span className="text-xs text-muted-foreground hidden md:block">
                    {format(new Date(exp.created_date), 'dd/MM/yy HH:mm', { locale: dateLocale })}
                  </span>
                )}
                {exp.file_url && exp.status === 'completed' && (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label="Ouvrir l'export"
                    onClick={() => openFile(fileOf(exp.file_url)).catch(() => toast.error("L'export n'a pas pu être ouvert. Réessayez."))}
                  >
                    <Download className="w-4 h-4" />
                  </Button>
                )}
                {/* Le fichier Excel se refait avec « Pour le comptable », pas ici. */}
                {onReuse && exp.export_type !== 'EXCEL' && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onReuse(exp)}
                    title="Reprendre cette période et ce format"
                    aria-label="Reprendre cette période et ce format"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}