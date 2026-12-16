import { base44 } from "@/api/base44Client";
import { purgeLocalData } from "@/lib/sessionPurge";

// Envoie automatiquement les factures en attente (groupées par mutuelle),
// purge les données locales puis déconnecte l'utilisateur.
export default async function performLogout() {
  try {
    try {
      const pendingInvoices = await base44.entities.Invoice.filter({ status: 'PENDING' });
      if (pendingInvoices.length > 0) {
        const groups = {};
        for (const inv of pendingInvoices) {
          const key = inv.oa_code || inv.oa_name || 'INCONNU';
          if (!groups[key]) groups[key] = { oa_code: key, oa_name: inv.oa_name || 'Mutuelle inconnue', invoices: [], total: 0, insuranceTotal: 0, patientTotal: 0 };
          groups[key].invoices.push(inv);
          groups[key].total += inv.total_amount || 0;
          groups[key].insuranceTotal += inv.insurance_contribution || 0;
          groups[key].patientTotal += inv.patient_contribution || 0;
        }

        for (const group of Object.values(groups)) {
          const batchNum = `LOT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${group.oa_code.slice(0, 6)}-AUTO`;
          const batch = await base44.entities.InvoiceBatch.create({
            batch_number: batchNum,
            oa_code: group.oa_code,
            oa_name: group.oa_name,
            invoice_count: group.invoices.length,
            total_amount: group.total,
            insurance_total: group.insuranceTotal,
            patient_total: group.patientTotal,
            status: 'SENT',
            invoice_ids: group.invoices.map(i => i.id),
            trigger: 'auto_logout',
            sent_at: new Date().toISOString()
          });
          for (const inv of group.invoices) {
            await base44.entities.Invoice.update(inv.id, { status: 'SENT', batch_id: batch.id, sent_at: new Date().toISOString() });
          }
        }
        console.info(`[Auto-send] ${pendingInvoices.length} facture(s) envoyée(s) en ${Object.keys(groups).length} lot(s) avant déconnexion`);
      }
    } catch (autoSendErr) {
      console.warn('Auto-send invoices before logout failed:', autoSendErr);
    }

    // Efface brouillons de consultation, cohortes et base hors-ligne
    // avant de rendre le poste à l'utilisateur suivant.
    await purgeLocalData();
    await base44.auth.logout();
    window.location.href = '/';
  } catch (error) {
    console.error('Erreur déconnexion:', error);
    // La purge locale doit avoir lieu même si l'envoi des factures ou
    // l'appel de déconnexion a échoué.
    await purgeLocalData().catch(() => {});
  }
}