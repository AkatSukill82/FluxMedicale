import { readFile } from '@/components/dossier/gatherRecord';
import { fileOf } from '@/components/documents/fileAddress';
import { plainError } from '@/lib/plainError';
import { ImportError } from '@/components/import/parse/xml';

/** Pièces que FluxMed sait lire. L'extension ment parfois : le type annoncé compte aussi. */
export const isReadable = (attachment) => /\.(xml|json|pdf|zip|smf|pmf|txt|lab|hl1|ho1|dat|rep|res)$/i.test(attachment.filename || '') || /xml|json|pdf|zip|text\/plain/i.test(attachment.content_type || '');

/** Contenu des pièces lisibles d'un message, pour les ranger dans un dossier. */
export async function loadAttachments(message) {
  const files = [];
  for (const [index, attachment] of (message.attachments || []).entries()) {
    if (!isReadable(attachment) || !fileOf(attachment.file_url).file_uri) continue;
    try {
      const { base64 } = await readFile('EHealthBoxMessage', message.id, index);
      files.push(new File([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], attachment.filename || 'piece-jointe', { type: attachment.content_type }));
    } catch (error) {
      throw new ImportError(`${attachment.filename || 'La pièce jointe'} n'a pas pu être ouverte. ${plainError(error)}`, 'unreadable');
    }
  }
  if (!files.length) throw new ImportError("Ce message n'a pas de pièce que FluxMed peut lire.", 'empty');
  return files;
}
