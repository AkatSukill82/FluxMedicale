import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { closeIfAlone, closeOtherSessions, closeSession, openSession, resumeSession } from '../../shared/access.ts';
import { serverError, signedInUser } from '../../shared/auth.ts';
import { notifyPerson } from '../../shared/notify.ts';
import { practiceStamp } from '../../shared/practice.ts';
import { asText, readBody } from '../../shared/input.ts';

/**
 * Authentification à deux facteurs — TOTP (RFC 6238).
 *
 * L'implémentation précédente était côté navigateur et inopérante :
 *  - le secret était tiré avec Math.random(), donc prédictible ;
 *  - il était envoyé à api.qrserver.com pour fabriquer le QR code, c'est-à-dire
 *    transmis en clair à un tiers ;
 *  - il était stocké tel quel malgré le nom de champ `_encrypted` ;
 *  - la vérification d'enrôlement se résumait à `code.length === 6` ;
 *  - le compteur de tentatives vivait dans un état React, réinitialisé par un
 *    simple rechargement de page.
 *
 * Ici le secret est tiré par le CSPRNG du serveur, chiffré en AES-256-GCM avant
 * stockage, et ne quitte le serveur qu'une seule fois, au moment de
 * l'enrôlement, pour permettre l'affichage du QR code (généré localement dans
 * le navigateur, sans service externe).
 *
 * Un code juste ouvre aussi l'accès aux dossiers (`shared/access.ts`) : les règles des entités l'exigent, un
 * mot de passe seul ne lit donc rien. `open` et `close` l'ouvrent et le ferment à la connexion et au départ.
 *
 * Secret requis dans Base44 (voir README, « Double authentification ») :
 *   MFA_ENCRYPTION_KEY   32 octets en hexadécimal (64 caractères)
 */

const DIGITS = 6;
const PERIOD = 30;
const SKEW_STEPS = 1;            // ±30 s de tolérance d'horloge
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const ENROLL_MINUTES = 15;
// Plafond compté sur des lignes distinctes du journal, donc fiable même si
// plusieurs essais arrivent en même temps.
const MAX_ATTEMPTS_PER_WINDOW = 10;
const BACKUP_CODE_COUNT = 10;
const ISSUER = 'FluxMed';

const B32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

// --- Base32 -----------------------------------------------------------------

function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(secret: string): Uint8Array {
  const clean = secret.replace(/=+$/, '').toUpperCase().replace(/\s/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const idx = B32_ALPHABET.indexOf(char);
    if (idx === -1) throw new Error('Secret TOTP invalide');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return out;
}

// --- TOTP -------------------------------------------------------------------

async function hotp(secret: Uint8Array, counter: number): Promise<string> {
  const buf = new ArrayBuffer(8);
  const view = new DataView(buf);
  // Compteur sur 64 bits big-endian.
  view.setUint32(0, Math.floor(counter / 2 ** 32));
  view.setUint32(4, counter >>> 0);

  const key = await crypto.subtle.importKey(
    'raw',
    secret,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, buf));

  // Troncature dynamique (RFC 4226 §5.4).
  const offset = sig[sig.length - 1] & 0x0f;
  const code = ((sig[offset] & 0x7f) << 24)
    | ((sig[offset + 1] & 0xff) << 16)
    | ((sig[offset + 2] & 0xff) << 8)
    | (sig[offset + 3] & 0xff);

  return String(code % 10 ** DIGITS).padStart(DIGITS, '0');
}

/** Comparaison à temps constant : ne renseigne pas sur la position d'un écart. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Vérifie un code sur la fenêtre autorisée.
 * @returns le pas de temps consommé, ou null si aucun ne correspond.
 */
async function verifyTotp(secretB32: string, code: string): Promise<number | null> {
  if (!/^\d{6}$/.test(code || '')) return null;
  const secret = base32Decode(secretB32);
  const current = Math.floor(Date.now() / 1000 / PERIOD);

  for (let drift = -SKEW_STEPS; drift <= SKEW_STEPS; drift += 1) {
    const counter = current + drift;
    if (timingSafeEqual(await hotp(secret, counter), code)) return counter;
  }
  return null;
}

// --- Chiffrement au repos ---------------------------------------------------

/** La clé n'a pas été ajoutée dans Base44, ou elle est mal recopiée : rien ne sert de réessayer. */
class MissingKey extends Error {}

const savedKey = (): string => (secrets.get('MFA_ENCRYPTION_KEY') || '').trim();
const isKey = (hex: string): boolean => /^[0-9a-f]{64}$/i.test(hex);

function serverKey(): string {
  const hex = savedKey();
  if (!isKey(hex)) throw new MissingKey();
  return hex;
}

async function encryptionKey(): Promise<CryptoKey> {
  const hex = serverKey();
  return crypto.subtle.importKey(
    'raw', fromHex(hex), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'],
  );
}

async function encryptSecret(plain: string) {
  const key = await encryptionKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain),
  );
  return { ciphertext: toHex(new Uint8Array(cipher)), iv: toHex(iv) };
}

async function decryptSecret(ciphertextHex: string, ivHex: string): Promise<string> {
  const key = await encryptionKey();
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromHex(ivHex) }, key, fromHex(ciphertextHex),
  );
  return new TextDecoder().decode(plain);
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return toHex(new Uint8Array(digest));
}

/** Empreinte liée à la clé du serveur : la base seule ne permet pas de tester des codes. */
async function backupCodeHash(value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(`backup:${serverKey()}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  return toHex(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value))));
}

/** Position d'un code encore utilisable, ou -1. Accepte les empreintes d'avant la clé. */
async function findBackupCode(entries: Array<Record<string, any>>, code: string): Promise<number> {
  const accepted = [await backupCodeHash(code), await sha256Hex(code)];
  return entries.findIndex((e) => !e.used && accepted.some((h) => timingSafeEqual(h, String(e.hash || ''))));
}

// --- Journal ----------------------------------------------------------------

async function journal(base44: any, email: string, action: string) {
  const [person] = await base44.asServiceRole.entities.User.filter({ email }, 'email', 1);
  await base44.asServiceRole.entities.AuditLog.create({
    ...(person && practiceStamp(person)), user_email: email, action, target_entity: 'MFADevice', timestamp: new Date().toISOString(),
  });
}

/** Inscrit l'essai AVANT de le vérifier. Renvoie true si le plafond est dépassé. */
async function tooManyAttempts(base44: any, email: string, device: Record<string, any>): Promise<boolean> {
  const windowStart = new Date(Date.now() - LOCKOUT_MINUTES * 60_000).toISOString();
  const since = device.last_used_at > windowStart ? device.last_used_at : windowStart;
  await journal(base44, email, 'MFA_ATTEMPT');
  const attempts = await base44.asServiceRole.entities.AuditLog.filter({
    user_email: email, action: 'MFA_ATTEMPT', timestamp: { $gt: since },
  }, '-timestamp', MAX_ATTEMPTS_PER_WINDOW + 1);
  return attempts.length > MAX_ATTEMPTS_PER_WINDOW;
}

// --- Codes de secours -------------------------------------------------------

function generateBackupCode(): string {
  // 4 groupes de 4 caractères non ambigus, tirés du CSPRNG.
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`;
}

// --- Verrouillage -----------------------------------------------------------

function isLocked(device: Record<string, any>): boolean {
  return Boolean(device.locked_until) && new Date(device.locked_until) > new Date();
}

async function registerFailure(base44: any, device: Record<string, any>) {
  const failed = (device.failed_attempts || 0) + 1;
  const patch: Record<string, unknown> = { failed_attempts: failed };
  if (failed >= MAX_FAILED_ATTEMPTS) {
    patch.locked_until = new Date(Date.now() + LOCKOUT_MINUTES * 60_000).toISOString();
    patch.failed_attempts = 0;
  }
  const db = base44.asServiceRole.entities;
  await db.MFADevice.update(device.id, patch);
  if (patch.locked_until) await warnOwner(db, device.user_email);
  return failed;
}

const WARNING = 'Plusieurs codes faux sur votre compte';

/** Prévient la personne que quelqu'un essaie des codes sur son compte. Une fois par jour suffit. */
async function warnOwner(db: Record<string, any>, email: string) {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const [warned] = await db.Notification.filter({ recipient_email: email, title: WARNING, created_date: { $gte: since } }, '-created_date', 1).catch(() => []);
  if (warned) return;
  await notifyPerson(db, email, {
    title: WARNING, message: "La vérification a été bloquée un quart d'heure. Si ce n'était pas vous, changez votre mot de passe.", link: 'Securite',
  });
}

/**
 * Note que le code a servi. Faux si un autre appel, parti au même instant, vient d'en utiliser un :
 * les deux ont lu le facteur avant que l'un ne l'écrive.
 */
async function spendCode(base44: any, device: Record<string, any>, values: Record<string, unknown>): Promise<boolean> {
  const { updated } = await base44.asServiceRole.entities.MFADevice.updateMany(
    { id: device.id, codes_used: device.codes_used ?? null },
    { $set: { ...values, codes_used: (device.codes_used || 0) + 1, failed_attempts: 0, locked_until: null, last_used_at: new Date().toISOString() } },
  );
  return updated === 1;
}

/**
 * Contrôle un code TOTP ou un code de secours sur le facteur actif, avec les
 * mêmes protections que la connexion (verrouillage, rejeu, usage unique).
 * @returns null si le code est accepté, sinon la réponse d'erreur à renvoyer.
 */
async function rejectUnlessProven(
  base44: any, device: Record<string, any>, code: unknown,
): Promise<Response | null> {
  if (isLocked(device)) {
    return Response.json({ error: 'Trop de tentatives. Réessayez plus tard.' }, { status: 429 });
  }
  const submitted = String(code || '').trim().toUpperCase();
  if (!submitted) {
    return Response.json({ error: 'Code de vérification requis' }, { status: 400 });
  }
  if (await tooManyAttempts(base44, device.user_email, device)) {
    return Response.json({ error: 'Trop de tentatives. Réessayez plus tard.' }, { status: 429 });
  }

  const alreadyUsed = () => Response.json({ error: 'Code déjà utilisé. Attendez le code suivant.' }, { status: 400 });

  if (/^\d{6}$/.test(submitted)) {
    const secret = await decryptSecret(device.totp_secret_encrypted, device.totp_secret_iv);
    const counter = await verifyTotp(secret, submitted);
    if (counter !== null && device.last_used_counter && counter <= device.last_used_counter) {
      return alreadyUsed();
    }
    if (counter !== null) return await spendCode(base44, device, { last_used_counter: counter }) ? null : alreadyUsed();
  } else {
    const entries = [...(device.backup_code_hashes || [])];
    const index = await findBackupCode(entries, submitted);
    if (index !== -1) {
      entries[index] = { ...entries[index], used: true, used_at: new Date().toISOString() };
      return await spendCode(base44, device, { backup_code_hashes: entries }) ? null : alreadyUsed();
    }
  }

  await registerFailure(base44, device);
  await journal(base44, device.user_email, 'MFA_VERIFY_FAILED');
  return Response.json({ error: 'Code invalide' }, { status: 400 });
}

/** Révoque les facteurs actifs, sauf éventuellement celui qui vient d'être activé. */
async function revokeActiveDevices(base44: any, email: string, exceptId?: string) {
  const devices = await base44.asServiceRole.entities.MFADevice.filter({
    user_email: email, device_type: 'TOTP', status: 'ACTIVE',
  });
  for (const device of devices || []) {
    if (device.id === exceptId) continue;
    await base44.asServiceRole.entities.MFADevice.update(device.id, {
      status: 'REVOKED', is_active: false,
    });
  }
}

/** Reflète l'état sur la fiche utilisateur. Sert à l'affichage, jamais au contrôle. */
async function reflectOnUser(base44: any, userId: string, enabled: boolean) {
  try {
    await base44.asServiceRole.entities.User.update(userId, { mfa_enabled: enabled });
  } catch (error) {
    console.error('mfa_enabled non mis à jour:', error?.message);
  }
}

async function activeDeviceFor(base44: any, email: string) {
  const devices = await base44.asServiceRole.entities.MFADevice.filter({
    user_email: email,
    device_type: 'TOTP',
    status: 'ACTIVE',
  });
  // Le plus récent fait foi si plusieurs facteurs actifs coexistent.
  return [...(devices || [])].sort(
    (a, b) => String(b.enrolled_at || '').localeCompare(String(a.enrolled_at || '')),
  )[0] || null;
}

// --- Handler ----------------------------------------------------------------

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await signedInUser(base44);
    if (!user) {
      return Response.json({ error: 'Non autorisé' }, { status: 401 });
    }

    const { action, code, current_code, device_name, jeton, appareil, fresh } = await readBody(req, 10_000);
    const db = base44.asServiceRole.entities;
    const start = () => openSession(db, user, appareil, req.headers.get('user-agent') || '');

    // Un utilisateur n'agit que sur son propre facteur : l'e-mail vient de la
    // session, jamais de la charge utile.
    const email = user.email;

    switch (action) {
      /**
       * Ouvre l'accès aux dossiers à ce navigateur. Une séance encore valable reprend sans code. Sinon, un
       * code est exigé dès que le compte en a un ; il peut être donné ici ou par `verify`.
       * `fresh` : la personne vient de se connecter, la séance laissée dans ce navigateur se ferme.
       */
      case 'open': {
        const device = await activeDeviceFor(base44, email);
        // L'écran s'y fie pour savoir qu'un code a été activé sur un autre appareil.
        if (Boolean(user.mfa_enabled) !== Boolean(device)) await reflectOnUser(base44, user.id, Boolean(device));
        if (fresh === true) await closeSession(db, user, jeton, appareil);
        const current = await resumeSession(db, user, jeton);
        if (current) return Response.json({ open: true, enrolled: Boolean(device), seance: current });
        if (device) {
          if (!code) {
            // Le passage horaire a pu manquer : un accès dont toutes les séances sont finies se ferme aussi ici.
            await closeIfAlone(db, user.id);
            return Response.json({ open: false, enrolled: true });
          }
          const rejected = await rejectUnlessProven(base44, device, code);
          if (rejected) return rejected;
        }
        return Response.json({ open: true, enrolled: Boolean(device), seance: await start() });
      }

      /** Déconnexion ou inactivité : ferme la séance de ce navigateur, pas celle d'un autre appareil. */
      case 'close': {
        await closeSession(db, user, jeton, appareil);
        return Response.json({ closed: true });
      }

      /**
       * Démarre l'enrôlement. Le secret en clair n'est renvoyé qu'ici, pour
       * l'affichage du QR code, et n'est plus jamais réémis ensuite.
       */
      case 'enroll_start': {
        // Remplacer un facteur actif exige de prouver qu'on le détient encore :
        // sinon une session volée suffirait à s'approprier la double
        // authentification.
        const current = await activeDeviceFor(base44, email);
        if (current) {
          const rejected = await rejectUnlessProven(base44, current, current_code);
          if (rejected) return rejected;
        }

        const secret = base32Encode(crypto.getRandomValues(new Uint8Array(20))); // 160 bits
        const { ciphertext, iv } = await encryptSecret(secret);

        // Un enrôlement en cours remplace le précédent.
        const pending = await base44.asServiceRole.entities.MFADevice.filter({
          user_email: email, device_type: 'TOTP', status: 'PENDING',
        });
        for (const device of pending || []) {
          await base44.asServiceRole.entities.MFADevice.delete(device.id);
        }

        const device = await base44.asServiceRole.entities.MFADevice.create({
          user_email: email,
          device_type: 'TOTP',
          device_name: asText(device_name, 100) || 'Application d\'authentification',
          totp_secret_encrypted: ciphertext,
          totp_secret_iv: iv,
          status: 'PENDING',
          remplace: current?.id || '',
          is_active: false,
          codes_used: 0,
          failed_attempts: 0,
          enrolled_at: new Date().toISOString(),
        });

        const label = encodeURIComponent(`${ISSUER}:${email}`);
        const otpauth = `otpauth://totp/${label}?secret=${secret}`
          + `&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1`
          + `&digits=${DIGITS}&period=${PERIOD}`;

        return Response.json({ device_id: device.id, secret, otpauth_url: otpauth });
      }

      /** Confirme l'enrôlement par un premier code valide, puis émet les codes de secours. */
      case 'enroll_confirm': {
        const pending = await base44.asServiceRole.entities.MFADevice.filter({
          user_email: email, device_type: 'TOTP', status: 'PENDING',
        });
        const device = pending?.[0];
        if (!device) {
          return Response.json({ error: 'Aucun enrôlement en cours' }, { status: 404 });
        }
        // Une demande oubliée, ou d'avant un autre enrôlement, ne remplace pas le code en place aujourd'hui.
        const current = await activeDeviceFor(base44, email);
        if (Date.parse(device.enrolled_at) < Date.now() - ENROLL_MINUTES * 60_000 || (device.remplace || '') !== (current?.id || '')) {
          await db.MFADevice.delete(device.id);
          return Response.json({ error: 'Cette demande a expiré. Recommencez depuis le début.' }, { status: 410 });
        }
        if (isLocked(device)) {
          return Response.json({ error: 'Trop de tentatives. Réessayez plus tard.' }, { status: 429 });
        }

        const secret = await decryptSecret(device.totp_secret_encrypted, device.totp_secret_iv);
        const counter = await verifyTotp(secret, code);
        if (counter === null) {
          await registerFailure(base44, device);
          return Response.json({ valid: false, error: 'Code invalide' }, { status: 400 });
        }

        const codes = Array.from({ length: BACKUP_CODE_COUNT }, generateBackupCode);
        const hashes = await Promise.all(
          codes.map(async (c) => ({ hash: await backupCodeHash(c), used: false })),
        );

        await base44.asServiceRole.entities.MFADevice.update(device.id, {
          status: 'ACTIVE',
          is_active: true,
          failed_attempts: 0,
          locked_until: null,
          last_used_counter: counter,
          last_used_at: new Date().toISOString(),
          backup_code_hashes: hashes,
        });

        // L'ancien appareil ne doit plus ouvrir de session, et les autres navigateurs doivent donner le code.
        await revokeActiveDevices(base44, email, device.id);
        await closeOtherSessions(db, user, jeton);
        const seance = await resumeSession(db, user, jeton) || await start();
        await reflectOnUser(base44, user.id, true);
        await journal(base44, email, 'MFA_ENROLL');

        // Les codes en clair ne sont renvoyés qu'ici : seuls leurs hachages
        // sont conservés.
        return Response.json({ valid: true, backup_codes: codes, seance });
      }

      /** Vérifie un code TOTP. Rejeu bloqué, verrouillage appliqué côté serveur. */
      case 'verify': {
        const device = await activeDeviceFor(base44, email);
        if (!device) {
          return Response.json({ valid: false, error: 'Aucun facteur TOTP actif' }, { status: 404 });
        }
        if (isLocked(device)) {
          return Response.json({
            valid: false,
            error: 'Compte temporairement bloqué',
            locked_until: device.locked_until,
          }, { status: 429 });
        }

        if (await tooManyAttempts(base44, email, device)) {
          return Response.json({ valid: false, error: 'Compte temporairement bloqué' }, { status: 429 });
        }

        const secret = await decryptSecret(device.totp_secret_encrypted, device.totp_secret_iv);
        const counter = await verifyTotp(secret, code);

        if (counter === null) {
          const failed = await registerFailure(base44, device);
          await journal(base44, email, 'MFA_VERIFY_FAILED');
          return Response.json({
            valid: false,
            remaining_attempts: Math.max(0, MAX_FAILED_ATTEMPTS - failed),
          });
        }

        // Un code déjà consommé ne peut pas resservir dans sa fenêtre de 30 s.
        const isReplay = device.last_used_counter && counter <= device.last_used_counter;
        if (isReplay || !await spendCode(base44, device, { last_used_counter: counter })) {
          return Response.json({ valid: false, error: 'Code déjà utilisé' });
        }
        await journal(base44, email, 'MFA_VERIFY_SUCCESS');

        return Response.json({ valid: true, seance: await start() });
      }

      /** Vérifie un code de secours. Usage unique, invalidé immédiatement. */
      case 'verify_backup_code': {
        const device = await activeDeviceFor(base44, email);
        if (!device) {
          return Response.json({ valid: false, error: 'Aucun facteur TOTP actif' }, { status: 404 });
        }
        if (isLocked(device)) {
          return Response.json({ valid: false, error: 'Compte temporairement bloqué' }, { status: 429 });
        }

        if (await tooManyAttempts(base44, email, device)) {
          return Response.json({ valid: false, error: 'Compte temporairement bloqué' }, { status: 429 });
        }

        const submitted = String(code || '').trim().toUpperCase();
        const entries = device.backup_code_hashes || [];
        const index = await findBackupCode(entries, submitted);

        if (index === -1) {
          await registerFailure(base44, device);
          await journal(base44, email, 'MFA_VERIFY_FAILED');
          return Response.json({ valid: false, error: 'Code de secours invalide ou déjà utilisé' });
        }

        entries[index] = { ...entries[index], used: true, used_at: new Date().toISOString() };
        if (!await spendCode(base44, device, { backup_code_hashes: entries })) {
          return Response.json({ valid: false, error: 'Code de secours invalide ou déjà utilisé' });
        }

        await journal(base44, email, 'MFA_BACKUP_CODE_USED');
        const remaining = entries.filter((e: any) => !e.used).length;
        return Response.json({ valid: true, remaining_backup_codes: remaining, seance: await start() });
      }

      /** Désactive la double authentification. Exige un code valide. */
      case 'disable': {
        const device = await activeDeviceFor(base44, email);
        if (!device) {
          return Response.json({ error: 'Aucun facteur TOTP actif' }, { status: 404 });
        }
        const rejected = await rejectUnlessProven(base44, device, code);
        if (rejected) return rejected;

        await revokeActiveDevices(base44, email);
        await reflectOnUser(base44, user.id, false);
        await journal(base44, email, 'MFA_REVOKE');
        return Response.json({ disabled: true });
      }

      /** État du facteur, pour l'interface. Ne divulgue jamais le secret. */
      case 'status': {
        const device = await activeDeviceFor(base44, email);
        const isReady = isKey(savedKey());
        // Clé perdue alors que des codes sont activés : l'administrateur doit remettre la même, pas une nouvelle.
        const isLost = !isReady && user.role === 'admin' && (await db.MFADevice.filter({ status: 'ACTIVE' }, 'enrolled_at', 1)).length > 0;
        return Response.json({
          ready: isReady,
          ...(isLost && { key_lost: true }),
          enrolled: Boolean(device),
          enrolled_at: device?.enrolled_at || null,
          last_used_at: device?.last_used_at || null,
          remaining_backup_codes:
            (device?.backup_code_hashes || []).filter((e: any) => !e.used).length,
        });
      }

      default:
        return Response.json({ error: 'Action non reconnue' }, { status: 400 });
    }
  } catch (error) {
    if (error instanceof MissingKey) {
      console.error('mfa : MFA_ENCRYPTION_KEY absente, ou pas 64 caractères hexadécimaux');
      return Response.json({
        error: "La double authentification n'est pas encore prête. L'administrateur doit ajouter une clé dans Base44 : page « Secrets », nom MFA_ENCRYPTION_KEY.",
        code: 'cle_absente',
      }, { status: 503 });
    }
    return serverError('mfa', error);
  }
}
