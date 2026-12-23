/**
 * Lecture d'un fichier .eid (XML) enregistré par l'eID Viewer officiel.
 * Il contient l'adresse, que les certificats lus par Web eID n'ont pas.
 * Schéma : plugins_tools/eid-viewer/xml/eidv4.xsd du dépôt Fedict/eid-mw.
 */
const MAX_SIZE = 2 * 1024 * 1024;

export async function readEidFile(file) {
  if (!file || file.size > MAX_SIZE) throw new Error("Ce fichier n'est pas un fichier .eid valide.");
  const xml = new DOMParser().parseFromString(await file.text(), 'application/xml');
  const identity = xml.querySelector('eid > identity');
  if (xml.querySelector('parsererror') || !identity) {
    throw new Error("Ce fichier n'est pas un fichier .eid. Enregistrez-le depuis l'eID Viewer.");
  }

  const text = (selector) => xml.querySelector(`eid > ${selector}`)?.textContent.trim() || '';
  const [, year, month, day] = /^(\d{4})(\d{2})(\d{2})$/.exec(identity.getAttribute('dateofbirth') || '') || [];
  const street = text('address > streetandnumber');
  const city = text('address > municipality');

  return {
    nationalNumber: identity.getAttribute('nationalnumber') || '',
    lastName: text('identity > name'),
    firstName: text('identity > firstname'),
    birthDate: year ? `${year}-${month}-${day}` : null,
    gender: identity.getAttribute('gender'),
    address: street || city
      ? { line: street ? [street] : [], postalCode: text('address > zip'), city, country: 'BE' }
      : null,
  };
}
