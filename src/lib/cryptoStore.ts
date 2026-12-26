/**
 * Client-side AES-256-GCM encryption for conversion history scripts.
 * Each conversion gets a unique 5-character alphanumeric access code (letters + digits).
 * Plaintext scripts are encrypted BEFORE leaving the browser so Firestore stores only ciphertext + SHA-256 code hash.
 */

const ENC_PREFIX = 'ENC1:';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const ALL_CHARS = LETTERS + DIGITS;
const CODE_VAULT_KEY = 'thanh_am_code_vault_v1';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function normalizeAccessCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
}

/**
 * Generates a cryptographically random 5-character code guaranteed to include both letters and digits.
 */
export function generateAccessCode(): string {
  const buf = new Uint8Array(10);
  crypto.getRandomValues(buf);
  const chars: string[] = [
    LETTERS[buf[0] % LETTERS.length],
    LETTERS[buf[1] % LETTERS.length],
    DIGITS[buf[2] % DIGITS.length],
    DIGITS[buf[3] % DIGITS.length],
    ALL_CHARS[buf[4] % ALL_CHARS.length],
  ];
  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = buf[5 + i] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

export function isEncryptedPayload(value: string | undefined | null): boolean {
  return typeof value === 'string' && value.startsWith(ENC_PREFIX);
}

export async function hashAccessCode(ownerId: string, code: string): Promise<string> {
  const normalized = normalizeAccessCode(code);
  const raw = new TextEncoder().encode(`thanh-am-v1:${ownerId}:${normalized}`);
  const digest = await crypto.subtle.digest('SHA-256', raw);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function deriveAesKey(ownerId: string, code: string, salt: Uint8Array): Promise<CryptoKey> {
  const normalized = normalizeAccessCode(code);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(`${ownerId}:${normalized}`),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const saltBuf = new Uint8Array(salt.byteLength);
  saltBuf.set(salt);
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBuf,
      iterations: 60000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptTextWithCode(
  plainText: string,
  ownerId: string,
  code: string
): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(12));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(ownerId, code, salt);
  const encoded = new TextEncoder().encode(plainText);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return `${ENC_PREFIX}${bytesToBase64(salt)}:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipher))}`;
}

export async function decryptTextWithCode(
  payload: string,
  ownerId: string,
  code: string
): Promise<string> {
  if (!isEncryptedPayload(payload)) return payload;
  const parts = payload.slice(ENC_PREFIX.length).split(':');
  if (parts.length !== 3) {
    throw new Error('Dữ liệu mã hóa không hợp lệ.');
  }
  const [saltB64, ivB64, cipherB64] = parts;
  const salt = base64ToBytes(saltB64);
  const iv = base64ToBytes(ivB64);
  const cipher = base64ToBytes(cipherB64);
  const key = await deriveAesKey(ownerId, code, salt);
  try {
    const ivBuf = new Uint8Array(iv.byteLength);
    ivBuf.set(iv);
    const cipherBuf = new Uint8Array(cipher.byteLength);
    cipherBuf.set(cipher);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ivBuf }, key, cipherBuf);
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error('Mã 5 ký tự không đúng. Vui lòng kiểm tra lại.');
  }
}

// Local-only convenience vault so the creator can recall their 5-char code on the same device
// without ever storing the plaintext key in Firestore.
function readVault(): Record<string, string> {
  try {
    const raw = localStorage.getItem(CODE_VAULT_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveLocalAccessCode(conversionId: string, code: string): void {
  try {
    const vault = readVault();
    vault[conversionId] = normalizeAccessCode(code);
    localStorage.setItem(CODE_VAULT_KEY, JSON.stringify(vault));
  } catch {
    // ignore storage quota errors
  }
}

export function getLocalAccessCode(conversionId: string): string | null {
  const vault = readVault();
  return vault[conversionId] || null;
}

export function deleteLocalAccessCode(conversionId: string): void {
  try {
    const vault = readVault();
    delete vault[conversionId];
    localStorage.setItem(CODE_VAULT_KEY, JSON.stringify(vault));
  } catch {
    // ignore
  }
}
