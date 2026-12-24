import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { AdaptiveTable } from '@/components/ui/adaptive-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertTriangle, Clock, Send, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { plainError } from '@/lib/plainError';
import { formatDateSafe } from '@/components/facturation/invoiceUtils';
import { OVERDUE_DAYS, addNote, formatEuros, getRemaining, getWaitingDays, isLate } from './tiersPayantUtils';

function getOverdueLevel(days) {
  if (days >= 120) return { label: 'Critique', color: 'bg-red-600 text-white', textColor: 'text-red-700', bgRow: 'bg-red-50' };
  if (days >= 90) return { label: 'Urgent', color: 'bg-red-100 text-red-800', textColor: 'text-red-600', bgRow: 'bg-orange-50' };
  return { label: 'En retard', color: 'bg-orange-100 text-orange-800', textColor: 'text-orange-600', bgRow: 'bg-yellow-50/50' };
}

export default function OverdueInvoicesAlert({ factures, onSelectFacture, canEdit = false }) {
  const queryClient = useQueryClient();
  const [savingId, setSavingId] = useState(null);

  const overdueFactures = factures
    .filter(isLate)
    .map(f => {
      const daysOverdue = getWaitingDays(f);
      return { ...f, daysOverdue, level: getOverdueLevel(daysOverdue) };
    })
    .sort((a, b) => b.daysOverdue - a.daysOverdue);

  const totalOverdue = overdueFactures.reduce((s, f) => s + getRemaining(f), 0);
  const criticalCount = overdueFactures.filter(f => f.daysOverdue >= 120).length;

  // Trace d'une relance faite par le cabinet : rien n'est envoyé à la mutuelle d'ici.
  const handleSendReminder = async (facture) => {
    setSavingId(facture.id);
    try {
      await addNote(facture.id, `Relance de la mutuelle notée (${facture.daysOverdue} jours d'attente)`);
      queryClient.invalidateQueries({ queryKey: ['tiersPayantFactures'] });
      toast.success(`Relance notée sur la facture de ${facture.patient_name || 'ce patient'}`, {
        description: 'Aucun message n\'est envoyé à la mutuelle.'
      });
    } catch (err) {
      toast.error("La relance n'a pas été notée", { description: plainError(err) });
    } finally {
      setSavingId(null);
    }
  };

  if (overdueFactures.length === 0) return null;

  return (
    <div className="space-y-4">
      {/* Alert banner */}
      <Alert variant="destructive" className="border-red-300 bg-red-50">
        <AlertTriangle className="w-5 h-5" />
        <AlertTitle className="text-base font-bold">
          {overdueFactures.length} facture(s) impayée(s) depuis {OVERDUE_DAYS} jours ou plus
        </AlertTitle>
        <AlertDescription className="mt-1">
          <span className="font-semibold">{formatEuros(totalOverdue)}</span> en attente de paiement mutuelle.
          {criticalCount > 0 && (
            <span className="ml-2 text-red-800 font-bold">
              {criticalCount} facture(s) à 120 jours ou plus, à traiter en priorité.
            </span>
          )}
        </AlertDescription>
      </Alert>

      {/* Overdue list */}
      <Card className="border-red-200">
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Clock className="w-4 h-4 text-red-600" />
            Détail des factures en retard
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <AdaptiveTable className="w-full">
              <thead>
                <tr className="border-b bg-slate-50">
                  <th className="text-left py-2.5 px-4 text-xs font-semibold text-slate-600">Retard</th>
                  <th className="text-left py-2.5 px-4 text-xs font-semibold text-slate-600">Patient</th>
                  <th className="text-left py-2.5 px-4 text-xs font-semibold text-slate-600">Mutuelle</th>
                  <th className="text-left py-2.5 px-4 text-xs font-semibold text-slate-600">Date envoi</th>
                  <th className="text-right py-2.5 px-4 text-xs font-semibold text-slate-600">Montant dû</th>
                  <th className="text-left py-2.5 px-4 text-xs font-semibold text-slate-600">Niveau</th>
                  <th className="text-right py-2.5 px-4 text-xs font-semibold text-slate-600">Actions</th>
                </tr>
              </thead>
              <tbody>
                {overdueFactures.map(f => (
                  <tr key={f.id} className={`border-b border-slate-100 ${f.level.bgRow} hover:bg-slate-100 transition-colors`}>
                    <td className="py-2.5 px-4">
                      <span className={`text-lg font-bold ${f.level.textColor}`}>{f.daysOverdue}j</span>
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-sm">{f.patient_name || 'N/A'}</p>
                      <p className="text-xs text-slate-500">{f.numero_facture}</p>
                    </td>
                    <td className="py-2.5 px-4 text-sm">{f.mutuelle_nom || f.mutuelle_code}</td>
                    <td className="py-2.5 px-4 text-sm text-slate-600">
                      {formatDateSafe(f.date_envoi)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <span className="font-bold text-sm">{formatEuros(getRemaining(f))}</span>
                    </td>
                    <td className="py-2.5 px-4">
                      <Badge className={f.level.color}>{f.level.label}</Badge>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex justify-end gap-1">
                        {canEdit && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-10 w-10"
                            onClick={() => handleSendReminder(f)}
                            disabled={savingId === f.id}
                            title="Noter une relance"
                            aria-label="Noter une relance"
                          >
                            <Send className="w-3.5 h-3.5" />
                          </Button>
                        )}
                        <Button variant="ghost" size="icon" className="h-10 w-10" onClick={() => onSelectFacture?.(f)} title="Voir détails" aria-label="Voir détails">
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </AdaptiveTable>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}