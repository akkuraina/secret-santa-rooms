/**
 * Browser-only identity storage.
 *
 * Your private key lives in localStorage (or sessionStorage for dev "tab"
 * identities) and in your personal link's #fragment. URL fragments are never
 * sent to any server, and we strip them from the address bar as soon as the
 * page reads them so they don't linger on a screen share.
 */
import { fromBase64Url, toBase64Url, utf8 } from "./crypto";

export interface Identity {
  v: 1;
  code: string;
  pid: string;
  token: string;
  name: string;
  /** PKCS#8 private key, base64url. Never sent to the server. */
  sk: string;
  /** SPKI public key, base64url. */
  pk: string;
}

const meKey = (code: string) => `ssr:me:${code}`;
const adminKey = (code: string) => `ssr:admin:${code}`;
const ROOMS_KEY = "ssr:rooms";

function store(kind: "local" | "session"): Storage | null {
  try {
    return kind === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function read(key: string): string | null {
  return store("session")?.getItem(key) ?? store("local")?.getItem(key) ?? null;
}

function write(key: string, value: string, sessionOnly = false) {
  try {
    store(sessionOnly ? "session" : "local")?.setItem(key, value);
  } catch {
    /* storage full or blocked: the personal link still works */
  }
}

function isIdentity(x: unknown, code: string): x is Identity {
  const o = x as Identity;
  return (
    !!o && o.v === 1 && o.code === code &&
    [o.pid, o.token, o.name, o.sk, o.pk].every((s) => typeof s === "string" && s.length > 0)
  );
}

export function loadIdentity(code: string): Identity | null {
  try {
    const raw = read(meKey(code));
    const parsed = raw ? JSON.parse(raw) : null;
    return isIdentity(parsed, code) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveIdentity(id: Identity, sessionOnly = false) {
  write(meKey(id.code), JSON.stringify(id), sessionOnly);
  rememberRoom(id.code);
}

export function clearIdentity(code: string) {
  store("session")?.removeItem(meKey(code));
  store("local")?.removeItem(meKey(code));
}

export function loadAdminToken(code: string): string | null {
  return read(adminKey(code));
}

export function saveAdminToken(code: string, token: string, sessionOnly = false) {
  write(adminKey(code), token, sessionOnly);
  rememberRoom(code);
}

// ------------------------------------------------------------------ links

export function personalLink(id: Identity, { tab = false } = {}): string {
  const payload = toBase64Url(utf8(JSON.stringify(id)));
  return `${window.location.origin}/room/${id.code}#key=${payload}${tab ? "&tab=1" : ""}`;
}

export function adminLink(code: string, token: string, { tab = false } = {}): string {
  return `${window.location.origin}/room/${code}#admin=${encodeURIComponent(token)}${tab ? "&tab=1" : ""}`;
}

export function inviteLink(code: string): string {
  return `${window.location.origin}/room/${code}`;
}

/**
 * Reads #key=... / #admin=... from the URL and saves them. Idempotent and
 * safe to call during render; pair it with stripFragment() in an effect.
 */
type FragmentResult = { restoredIdentity: boolean; restoredAdmin: boolean };
// React may call state initialisers twice (StrictMode); the first call strips
// the fragment, so remember what it found for this page load.
const consumed = new Map<string, FragmentResult>();

export function consumeFragment(code: string): FragmentResult {
  const cached = consumed.get(code);
  if (cached) return cached;
  const result = readFragment(code);
  consumed.set(code, result);
  return result;
}

function readFragment(code: string): FragmentResult {
  const result = { restoredIdentity: false, restoredAdmin: false };
  if (typeof window === "undefined" || !window.location.hash) return result;
  const params = new URLSearchParams(window.location.hash.slice(1));
  const sessionOnly = params.get("tab") === "1";

  const key = params.get("key");
  if (key) {
    try {
      const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(key)));
      if (isIdentity(parsed, code)) {
        saveIdentity(parsed, sessionOnly);
        result.restoredIdentity = true;
      }
    } catch {
      /* malformed link: ignore */
    }
  }
  const admin = params.get("admin");
  if (admin && /^[A-Za-z0-9_-]{20,100}$/.test(admin)) {
    saveAdminToken(code, admin, sessionOnly);
    result.restoredAdmin = true;
  }
  return result;
}

/**
 * Removes #key / #admin from the address bar so a private key doesn't sit in
 * the URL during a screen share. Call from an effect, not during render.
 */
export function stripFragment() {
  if (!window.location.hash) return;
  const params = new URLSearchParams(window.location.hash.slice(1));
  if (params.has("key") || params.has("admin")) {
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  }
}

// ------------------------------------------------------------------ "your rooms" on the home page

export function rememberedRooms(): string[] {
  try {
    const raw = store("local")?.getItem(ROOMS_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((c): c is string => typeof c === "string").slice(0, 10) : [];
  } catch {
    return [];
  }
}

export function rememberRoom(code: string) {
  const list = [code, ...rememberedRooms().filter((c) => c !== code)].slice(0, 10);
  write(ROOMS_KEY, JSON.stringify(list));
}

export function forgetRoom(code: string) {
  write(ROOMS_KEY, JSON.stringify(rememberedRooms().filter((c) => c !== code)));
}
