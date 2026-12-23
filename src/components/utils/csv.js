/**
 * Export CSV lisible par Excel (séparateur « ; », BOM UTF-8 pour les accents).
 */

function escapeCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  // Une cellule commençant par = + - @ serait exécutée comme formule par le tableur.
  if (/^[=+\-@\t\r]/.test(text) && !/^[+-]?[\d\s.,/]+$/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(rows) {
  return rows.map(row => row.map(escapeCell).join(';')).join('\r\n');
}

export function downloadCsv(filename, rows) {
  const blob = new Blob([`\uFEFF${toCsv(rows)}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Révocation différée : immédiate, elle annule le téléchargement sur certains navigateurs.
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
