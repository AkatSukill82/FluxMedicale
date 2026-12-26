/** Messages de laboratoire inventés, pour la démo et les essais. */

/** @param {[code, nom, normes, unité, signe, valeur][]} results */
export const healthOne = ({ order, laboratory, family, given, sex, birth, niss = '', date, state = 'C', results, text = '' }) => [
  `A1\\${order}\\${laboratory}\\`, `A2\\${order}\\${family}\\${given}\\${sex}\\${birth}\\`, `A4\\${order}\\\\${date}\\0815\\${state}\\`, `A5\\${order}\\\\${niss}\\`,
  ...results.map((fields) => `L1\\${order}\\${fields.join('\\')}\\`), ...(text ? [`L5\\${order}\\TXT\\${text}\\`] : []), 'END',
].join('\r\n');

export const medidoc = ({ order, laboratory, family, given, sex, birth, date, title, lines }) => [
  '1/02345/67/890', laboratory, 'RUE FICTIVE 2', '5000   NAMUR', '081/00.00.00', '', date, '1/11111/11/111', 'DOCTEUR                 FICTIF',
  '#A', `${family.padEnd(24)}${given}`, birth, sex, date, order, 'C', '#Rb', title, ...lines, '#R/', '#A/', '#/',
].join('\r\n');

export const labMessage = (owner, id, received, { sender, subject = 'Résultats de laboratoire', filename = 'resultat.txt', type = 'text/plain' }) => ({
  id, created_by: owner.email, created_by_id: owner.id, created_date: received, message_id: `EHB-${id}`, sender: '81234567', sender_name: sender, subject, content: 'Voir le fichier joint.',
  message_type: 'LAB_RESULT', received_date: received, status: 'UNREAD', attachments: [{ filename, content_type: type, file_url: `prive/${id}` }],
});
