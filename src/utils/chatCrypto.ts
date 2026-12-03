/**
 * Cifrado cliente AES-256-GCM para mensajes de chats privados 1 a 1 (dm_...).
 *
 * - Cada mensaje se cifra con un IV aleatorio de 96 bits (12 bytes) antes de enviarse a Supabase,
 *   produciendo un formato compacto `ENC_V1:<base64(iv + ciphertext + authTag)>`.
 * - La clave AES-256 se deriva de forma determinista mediante HKDF-SHA256 a partir del canal
 *   canónico `dm_<PIN_A>_<PIN_B>` para que ambos participantes puedan descifrar sus mensajes
 *   desde cualquiera de sus dispositivos sin perder el historial.
 * - 100% retrocompatible: si un mensaje antiguo en Supabase no tiene prefijo `ENC_V1:`,
 *   `decryptChatText` lo devuelve intacto sin errores.
 */

const ENC_PREFIX = 'ENC_V1:';
const APP_SALT = new TextEncoder().encode('burbuja-lgbtiqa-private-chat-aes256-gcm-v1');
const HKDF_INFO = new TextEncoder().encode('burbuja-dm-message-key-v1');

const keyCache = new Map<string, Promise<CryptoKey>>();

export function isEncryptedDmChannel(channelId?: string | null): boolean {
  return typeof channelId === 'string' && channelId.startsWith('dm_');
}

export function isEncryptedPayload(text?: string | null): boolean {
  return typeof text === 'string' && text.startsWith(ENC_PREFIX);
}

function getCanonicalChannelId(channelId: string): string {
  const parts = channelId
    .replace(/^dm_/i, '')
    .split('_')
    .map((p) => p.toUpperCase().trim())
    .filter(Boolean)
    .sort();
  return `dm_${parts.join('_')}`;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function hasWebCrypto(): boolean {
  return typeof globalThis !== 'undefined' && !!globalThis.crypto?.subtle;
}

async function getRoomKey(channelId: string): Promise<CryptoKey> {
  const canonical = getCanonicalChannelId(channelId);
  const existing = keyCache.get(canonical);
  if (existing) return existing;

  const promise = (async () => {
    const rawMaterial = new TextEncoder().encode(`burbuja::${canonical}::e2e`);
    const baseKey = await globalThis.crypto.subtle.importKey(
      'raw',
      rawMaterial,
      { name: 'HKDF' },
      false,
      ['deriveKey']
    );
    return globalThis.crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: APP_SALT,
        info: HKDF_INFO,
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  })();

  keyCache.set(canonical, promise);
  return promise;
}

/**
 * Cifra un texto para guardarlo en `chat_messages.text` si el canal es privado (`dm_...`).
 * Si ya está cifrado, está vacío, no es un DM o no hay Web Crypto disponible, devuelve el texto tal cual.
 */
export async function encryptChatText(channelId: string, plainText: string): Promise<string> {
  if (!plainText || !isEncryptedDmChannel(channelId) || isEncryptedPayload(plainText)) {
    return plainText;
  }
  if (!hasWebCrypto()) {
    return plainText;
  }

  try {
    const key = await getRoomKey(channelId);
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(plainText);
    const cipherBuf = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      encoded
    );
    const cipherBytes = new Uint8Array(cipherBuf);
    const combined = new Uint8Array(iv.length + cipherBytes.length);
    combined.set(iv, 0);
    combined.set(cipherBytes, iv.length);
    return `${ENC_PREFIX}${bytesToBase64(combined)}`;
  } catch (err) {
    console.warn('[chatCrypto] No se pudo cifrar el mensaje, usando respaldo:', err);
    return plainText;
  }
}

/**
 * Descifra un mensaje leído de `chat_messages.text`.
 * Retrocompatible con mensajes antiguos en texto plano.
 */
export async function decryptChatText(channelId: string, storedText?: string | null): Promise<string> {
  if (!storedText) return '';
  if (!isEncryptedPayload(storedText)) {
    return storedText;
  }
  if (!hasWebCrypto() || !isEncryptedDmChannel(channelId)) {
    return '🔒 Mensaje cifrado';
  }

  try {
    const payloadB64 = storedText.slice(ENC_PREFIX.length);
    const combined = base64ToBytes(payloadB64);
    if (combined.length < 13) return '🔒 Mensaje cifrado';
    const iv = combined.slice(0, 12);
    const cipherBytes = combined.slice(12);
    const key = await getRoomKey(channelId);
    const plainBuf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      cipherBytes
    );
    return new TextDecoder().decode(plainBuf);
  } catch (err) {
    console.warn('[chatCrypto] Error descifrando mensaje:', err);
    return '🔒 Mensaje cifrado';
  }
}
