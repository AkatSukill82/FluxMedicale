/** Aides communes aux exports et aux fichiers téléchargés. */

/**
 * Cellule CSV : guillemets doublés, et texte commençant par = + - @ neutralisé
 * pour qu'un tableur ne l'exécute pas comme une formule.
 */
export const csvCell = (value) => {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+([.,]\d+)?$/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

/** Texte pour les formats sans guillemets : ni séparateur ni saut de ligne. */
export const plainField = (value) => String(value ?? '').replace(/[;\t\r\n]+/g, ' ').trim();

/**
 * Factures à transmettre au comptable. Une facture annulée n'y figure que si une
 * note de crédit la compense : sans elle, ou à l'inverse avec la seule note de
 * crédit, le total serait faux.
 */
export const selectExportable = (invoices) => {
  const credited = new Set(invoices.map((inv) => inv.credit_note_for).filter(Boolean));
  return invoices.filter((inv) => {
    if (inv.status === 'DRAFT') return false;
    if (inv.status === 'CANCELLED') return credited.has(inv.id);
    return true;
  });
};

export const inPeriod = (invoice, startDay, endDay) => {
  const day = invoice.invoice_date?.slice(0, 10);
  return !!day && day >= startDay && day <= endDay;
};

/** Répartit un montant sur des lignes ; la dernière absorbe l'arrondi. */
export const prorate = (amount, weights) => {
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  if (!totalWeight) return weights.map((_, i) => (i === 0 ? amount : 0));
  let allocated = 0;
  return weights.map((weight, i) => {
    if (i === weights.length - 1) return amount - allocated;
    const share = Math.round((amount * weight) / totalWeight);
    allocated += share;
    return share;
  });
};

/** Télécharge un fichier généré dans le navigateur, sans passer par le réseau. */
export const downloadFile = (parts, filename, mimeType) => {
  const url = URL.createObjectURL(new Blob(parts, { type: mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Laisser au navigateur le temps de démarrer le téléchargement.
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};

/** Le BOM indique l'UTF-8 à Excel, mais il rend un fichier JSON illisible. */
export const downloadTextFile = (content, filename, mimeType) =>
  downloadFile(mimeType.includes('json') ? [content] : ['\ufeff', content], filename, mimeType);
