import { ImportError } from './xml.js';

const starts = (bytes, ...prefix) => prefix.every((byte, i) => bytes[i] === byte);

/** Encodage donné par les premiers octets, ou écrit dans la déclaration XML. */
function announced(head) {
  if (starts(head, 0xef, 0xbb, 0xbf)) return { label: 'utf-8', sure: true };
  if (starts(head, 0xff, 0xfe) || starts(head, 0x3c, 0x00)) return { label: 'utf-16le', sure: true };
  if (starts(head, 0xfe, 0xff) || starts(head, 0x00, 0x3c)) return { label: 'utf-16be', sure: true };
  const declaration = new TextDecoder('windows-1252').decode(head.subarray(0, 200));
  return { label: declaration.match(/^\s*<\?xml[^>]*encoding\s*=\s*["']([\w.:-]+)["']/i)?.[1]?.toLowerCase() || null, sure: false };
}

/**
 * Lit le fichier une première fois pour savoir comment le décoder et ce qu'il contient.
 * Un fichier d'ancien logiciel annonce souvent un encodage qui n'est pas le sien : on essaie
 * l'UTF-8 strict, qui ne se confond pas avec un autre, avant de croire l'annonce.
 *
 * @returns { encoding, warning, start } : `start` est le début du texte décodé
 */
export async function inspect(source, { signal } = {}) {
  const strict = new TextDecoder('utf-8', { fatal: true });
  let head = new Uint8Array(0);
  let isUtf8 = true;
  for await (const chunk of source.open()) {
    signal?.throwIfAborted();
    if (head.length < 4096) {
      const joined = new Uint8Array(head.length + Math.min(chunk.length, 4096));
      joined.set(head);
      joined.set(chunk.subarray(0, 4096), head.length);
      head = joined;
    }
    if (isUtf8) {
      try { strict.decode(chunk, { stream: true }); } catch { isUtf8 = false; }
    }
  }
  if (isUtf8) {
    try { strict.decode(); } catch { isUtf8 = false; }
  }

  const { label, sure } = announced(head);
  let encoding = sure ? label : 'utf-8';
  let warning = null;
  if (!sure && !isUtf8) {
    encoding = 'windows-1252'; // contient aussi l'ISO-8859-1
    if (label && !/^utf-?8$/.test(label)) {
      try { encoding = new TextDecoder(label).encoding; } catch { warning = `Encodage « ${label} » inconnu : vérifiez les accents.`; }
    } else if (label) {
      warning = "Le fichier annonce de l'UTF-8 mais n'en est pas : vérifiez les accents.";
    }
  }
  const start = new TextDecoder(encoding).decode(head, { stream: true });
  return { encoding, warning, start };
}

/** Texte d'un fichier, morceau par morceau. */
export async function* textChunks(source, encoding, { signal, onBytes } = {}) {
  const decoder = new TextDecoder(encoding);
  for await (const chunk of source.open()) {
    signal?.throwIfAborted();
    onBytes?.(chunk.length);
    // Des morceaux courts : l'écran répond entre deux
    for (let at = 0; at < chunk.length; at += 262_144) {
      yield decoder.decode(chunk.subarray(at, at + 262_144), { stream: true });
    }
  }
  const last = decoder.decode();
  if (last) yield last;
}

/** Octets d'un ReadableStream (l'itération directe manque encore à Safari). */
export async function* bytesOf(stream) {
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } catch (error) {
    if (error instanceof ImportError || error?.name === 'AbortError') throw error;
    throw new ImportError("Le fichier n'a pas pu être lu jusqu'au bout. S'il a été déplacé ou modifié, choisissez-le à nouveau.", 'unreadable');
  } finally {
    reader.cancel().catch(() => {});
  }
}
