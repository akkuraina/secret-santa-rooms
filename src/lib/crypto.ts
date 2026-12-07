/**
 * All cryptography for Secret Santa Rooms, built on the WebCrypto API.
 *
 * This module is isomorphic: it runs in the browser (where all real
 * encryption/decryption happens) and in Node >= 19 (for unit tests and for
 * the server's sanity check that an uploaded public key is RSA-OAEP 2048).
 *
 * Nothing in here ever sends data anywhere.
 */

const subtle = () => globalThis.crypto.subtle;

export const RSA_PARAMS: RsaHashedKeyGenParams = {
  name: "RSA-OAEP",
  modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]),
  hash: "SHA-256",
};

const RSA_IMPORT: RsaHashedImportParams = { name: "RSA-OAEP", hash: "SHA-256" };

/** Max plaintext for RSA-OAEP with a 2048-bit key and SHA-256: 256 - 2*32 - 2. */
export const RSA_MAX_PLAINTEXT_BYTES = 190;

/** A 2048-bit RSA ciphertext is 256 bytes = 342 base64url chars (no padding). */
export const RSA_CIPHERTEXT_B64_LENGTH = 342;

// ---------------------------------------------------------------- encoding

export function toBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = "";
  for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(s: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error("Invalid base64url");
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

export function utf8(s: string): Uint8Array<ArrayBuffer> {
  const bytes = enc.encode(s);
  const out = new Uint8Array(new ArrayBuffer(bytes.length));
  out.set(bytes);
  return out;
}

export function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(n));
  globalThis.crypto.getRandomValues(out);
  return out;
}

// ---------------------------------------------------------------- keys

export async function generateKeyPair(): Promise<CryptoKeyPair> {
  // Extractable so the private key can be saved to localStorage and encoded
  // into the personal link. It never leaves the browser otherwise.
  return (await subtle().generateKey(RSA_PARAMS, true, ["encrypt", "decrypt"])) as CryptoKeyPair;
}

export async function exportPublicKey(key: CryptoKey): Promise<string> {
  return toBase64Url(await subtle().exportKey("spki", key));
}

export async function exportPrivateKey(key: CryptoKey): Promise<string> {
  return toBase64Url(await subtle().exportKey("pkcs8", key));
}

export async function importPublicKey(spkiB64: string): Promise<CryptoKey> {
  return subtle().importKey("spki", fromBase64Url(spkiB64), RSA_IMPORT, true, ["encrypt"]);
}

/** Imported as non-extractable: once loaded for use, it can't be re-exported. */
export async function importPrivateKey(pkcs8B64: string): Promise<CryptoKey> {
  return subtle().importKey("pkcs8", fromBase64Url(pkcs8B64), RSA_IMPORT, false, ["decrypt"]);
}

/** True if the string is an RSA-OAEP 2048-bit SPKI public key. */
export async function isValidPublicKey(spkiB64: string): Promise<boolean> {
  try {
    const key = await importPublicKey(spkiB64);
    const alg = key.algorithm as RsaHashedKeyAlgorithm;
    return alg.name === "RSA-OAEP" && alg.modulusLength === 2048;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- RSA-OAEP

export async function rsaEncrypt(publicKey: CryptoKey, plaintext: string): Promise<string> {
  const bytes = utf8(plaintext);
  if (bytes.length > RSA_MAX_PLAINTEXT_BYTES) {
    throw new Error(`Plaintext too long for RSA-OAEP (${bytes.length} > ${RSA_MAX_PLAINTEXT_BYTES} bytes)`);
  }
  return toBase64Url(await subtle().encrypt({ name: "RSA-OAEP" }, publicKey, bytes));
}

export async function rsaDecrypt(privateKey: CryptoKey, ciphertextB64: string): Promise<string> {
  const pt = await subtle().decrypt({ name: "RSA-OAEP" }, privateKey, fromBase64Url(ciphertextB64));
  return dec.decode(pt);
}

// ---------------------------------------------------------------- assignment payloads

/** What a giver decrypts: who they're buying for. */
export interface GiftPayload {
  id: string;
  name: string;
}

export async function encryptGift(giverPublicKey: CryptoKey, giftee: GiftPayload): Promise<string> {
  return rsaEncrypt(giverPublicKey, JSON.stringify({ v: 1, id: giftee.id, n: giftee.name }));
}

export async function decryptGift(privateKey: CryptoKey, ciphertext: string): Promise<GiftPayload> {
  const data = JSON.parse(await rsaDecrypt(privateKey, ciphertext));
  if (data?.v !== 1 || typeof data.id !== "string" || typeof data.n !== "string") {
    throw new Error("Unrecognised assignment format");
  }
  return { id: data.id, name: data.n };
}

/** What a giftee decrypts after the party: who their Santa was. */
export async function encryptSanta(gifteePublicKey: CryptoKey, giverName: string): Promise<string> {
  return rsaEncrypt(gifteePublicKey, JSON.stringify({ v: 1, n: giverName }));
}

export async function decryptSanta(privateKey: CryptoKey, ciphertext: string): Promise<string> {
  const data = JSON.parse(await rsaDecrypt(privateKey, ciphertext));
  if (data?.v !== 1 || typeof data.n !== "string") throw new Error("Unrecognised santa format");
  return data.n;
}

// ---------------------------------------------------------------- hybrid (for longer notes)

/**
 * RSA-OAEP can only carry 190 bytes, so anonymous notes use a hybrid scheme:
 * a fresh AES-256-GCM key encrypts the text, and RSA-OAEP wraps that key.
 * Format: "v1.<wrappedKey>.<iv>.<ciphertext>" (all base64url).
 */
export async function hybridEncrypt(publicKey: CryptoKey, plaintext: string): Promise<string> {
  const aesKey = await subtle().generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
  const raw = await subtle().exportKey("raw", aesKey);
  const wrapped = await subtle().encrypt({ name: "RSA-OAEP" }, publicKey, raw);
  const iv = randomBytes(12);
  const ct = await subtle().encrypt({ name: "AES-GCM", iv }, aesKey, utf8(plaintext));
  return ["v1", toBase64Url(wrapped), toBase64Url(iv), toBase64Url(ct)].join(".");
}

export async function hybridDecrypt(privateKey: CryptoKey, payload: string): Promise<string> {
  const [v, wrapped, iv, ct] = payload.split(".");
  if (v !== "v1" || !wrapped || !iv || !ct) throw new Error("Unrecognised message format");
  const raw = await subtle().decrypt({ name: "RSA-OAEP" }, privateKey, fromBase64Url(wrapped));
  const aesKey = await subtle().importKey("raw", raw, { name: "AES-GCM" }, false, ["decrypt"]);
  const pt = await subtle().decrypt({ name: "AES-GCM", iv: fromBase64Url(iv) }, aesKey, fromBase64Url(ct));
  return dec.decode(pt);
}

// ---------------------------------------------------------------- fingerprints

const FINGERPRINT_EMOJI = [
  "🎄", "🎁", "⛄", "🦌", "🔔", "🕯️", "🍪", "🥛",
  "🧦", "🌟", "❄️", "🍭", "🧣", "🎅", "🤶", "🛷",
];

/**
 * A short, human-comparable fingerprint of a public key (4 emoji = 16 bits).
 * People compare these on the video call to check that the server didn't
 * swap in its own keys. Not a strong guarantee on its own, but it makes a
 * key-substitution attack noticeable.
 */
export async function keyFingerprint(spkiB64: string): Promise<string> {
  const digest = new Uint8Array(await subtle().digest("SHA-256", fromBase64Url(spkiB64)));
  const out: string[] = [];
  for (let i = 0; i < 4; i++) out.push(FINGERPRINT_EMOJI[digest[i] & 0x0f]);
  return out.join("");
}
