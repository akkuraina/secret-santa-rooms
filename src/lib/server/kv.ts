import { Redis } from "@upstash/redis";

/**
 * The tiny subset of Redis the app needs. Values are always strings; we do
 * our own JSON encoding so the Upstash client and the in-memory mock behave
 * identically.
 */
export interface KV {
  get(key: string): Promise<string | null>;
  /** Returns false if `nx` was set and the key already existed. */
  set(key: string, value: string, opts?: { nx?: boolean; exat?: number }): Promise<boolean>;
  del(...keys: string[]): Promise<void>;
  hget(key: string, field: string): Promise<string | null>;
  hset(key: string, values: Record<string, string>): Promise<void>;
  hgetall(key: string): Promise<Record<string, string>>;
  hdel(key: string, ...fields: string[]): Promise<void>;
  hlen(key: string): Promise<number>;
  lpush(key: string, value: string): Promise<void>;
  ltrim(key: string, start: number, stop: number): Promise<void>;
  lrange(key: string, start: number, stop: number): Promise<string[]>;
  incr(key: string): Promise<number>;
  expireat(key: string, unixSeconds: number): Promise<void>;
  /** Keys matching a prefix (memory store) / pattern (Redis). Only used on small key sets. */
  keysWithPrefix(prefix: string): Promise<string[]>;
}

// ------------------------------------------------------------------ Upstash

/** Normalises an HGETALL reply (flat array, object or null) into a string record. */
export function flatToRecord(res: unknown): Record<string, string> {
  if (!res) return {};
  if (Array.isArray(res)) {
    const out: Record<string, string> = {};
    for (let i = 0; i + 1 < res.length; i += 2) out[String(res[i])] = String(res[i + 1]);
    return out;
  }
  if (typeof res === "object") {
    return Object.fromEntries(
      Object.entries(res as Record<string, unknown>).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]),
    );
  }
  return {};
}

export class UpstashKV implements KV {
  constructor(private r: Redis) {}
  async get(key: string) {
    return (await this.r.get<string>(key)) ?? null;
  }
  async set(key: string, value: string, opts: { nx?: boolean; exat?: number } = {}) {
    const res = opts.exat
      ? opts.nx
        ? await this.r.set(key, value, { nx: true, exat: opts.exat })
        : await this.r.set(key, value, { exat: opts.exat })
      : opts.nx
        ? await this.r.set(key, value, { nx: true })
        : await this.r.set(key, value);
    return res === "OK";
  }
  async del(...keys: string[]) {
    if (keys.length) await this.r.del(...keys);
  }
  async hget(key: string, field: string) {
    return (await this.r.hget<string>(key, field)) ?? null;
  }
  async hset(key: string, values: Record<string, string>) {
    if (Object.keys(values).length) await this.r.hset(key, values);
  }
  async hgetall(key: string) {
    // With automaticDeserialization: false, Upstash returns HGETALL as the raw
    // flat array [field1, value1, field2, value2, ...], not an object.
    const res = (await this.r.hgetall(key)) as unknown;
    return flatToRecord(res);
  }
  async hdel(key: string, ...fields: string[]) {
    if (fields.length) await this.r.hdel(key, ...fields);
  }
  async hlen(key: string) {
    return this.r.hlen(key);
  }
  async lpush(key: string, value: string) {
    await this.r.lpush(key, value);
  }
  async ltrim(key: string, start: number, stop: number) {
    await this.r.ltrim(key, start, stop);
  }
  async lrange(key: string, start: number, stop: number) {
    return this.r.lrange<string>(key, start, stop);
  }
  async incr(key: string) {
    return this.r.incr(key);
  }
  async expireat(key: string, unixSeconds: number) {
    await this.r.expireat(key, unixSeconds);
  }
  async keysWithPrefix(prefix: string) {
    const out: string[] = [];
    let cursor: string | number = 0;
    do {
      const [next, keys]: [string | number, string[]] = await this.r.scan(cursor, { match: `${prefix}*`, count: 100 });
      out.push(...keys);
      cursor = next;
    } while (String(cursor) !== "0");
    return out;
  }
}

// ------------------------------------------------------------------ in-memory mock

type Entry =
  | { kind: "str"; v: string; exp: number | null }
  | { kind: "hash"; v: Map<string, string>; exp: number | null }
  | { kind: "list"; v: string[]; exp: number | null };

export class MemoryKV implements KV {
  private data = new Map<string, Entry>();

  private live(key: string): Entry | undefined {
    const e = this.data.get(key);
    if (e && e.exp !== null && e.exp <= Date.now()) {
      this.data.delete(key);
      return undefined;
    }
    return e;
  }
  private typed<K extends Entry["kind"]>(key: string, kind: K): Extract<Entry, { kind: K }> | undefined {
    const e = this.live(key);
    if (e && e.kind !== kind) throw new Error(`WRONGTYPE ${key}`);
    return e as Extract<Entry, { kind: K }> | undefined;
  }

  async get(key: string) {
    return this.typed(key, "str")?.v ?? null;
  }
  async set(key: string, value: string, opts: { nx?: boolean; exat?: number } = {}) {
    if (opts.nx && this.live(key)) return false;
    this.data.set(key, { kind: "str", v: value, exp: opts.exat ? opts.exat * 1000 : null });
    return true;
  }
  async del(...keys: string[]) {
    for (const k of keys) this.data.delete(k);
  }
  async hget(key: string, field: string) {
    return this.typed(key, "hash")?.v.get(field) ?? null;
  }
  async hset(key: string, values: Record<string, string>) {
    let e = this.typed(key, "hash");
    if (!e) {
      e = { kind: "hash", v: new Map(), exp: null };
      this.data.set(key, e);
    }
    for (const [f, v] of Object.entries(values)) e.v.set(f, v);
  }
  async hgetall(key: string) {
    return Object.fromEntries(this.typed(key, "hash")?.v ?? []);
  }
  async hdel(key: string, ...fields: string[]) {
    const e = this.typed(key, "hash");
    if (!e) return;
    for (const f of fields) e.v.delete(f);
    if (e.v.size === 0) this.data.delete(key);
  }
  async hlen(key: string) {
    return this.typed(key, "hash")?.v.size ?? 0;
  }
  async lpush(key: string, value: string) {
    let e = this.typed(key, "list");
    if (!e) {
      e = { kind: "list", v: [], exp: null };
      this.data.set(key, e);
    }
    e.v.unshift(value);
  }
  private range(len: number, start: number, stop: number): [number, number] {
    const s = start < 0 ? Math.max(len + start, 0) : start;
    const t = stop < 0 ? len + stop : Math.min(stop, len - 1);
    return [s, t];
  }
  async ltrim(key: string, start: number, stop: number) {
    const e = this.typed(key, "list");
    if (!e) return;
    const [s, t] = this.range(e.v.length, start, stop);
    e.v = s > t ? [] : e.v.slice(s, t + 1);
  }
  async lrange(key: string, start: number, stop: number) {
    const e = this.typed(key, "list");
    if (!e) return [];
    const [s, t] = this.range(e.v.length, start, stop);
    return s > t ? [] : e.v.slice(s, t + 1);
  }
  async incr(key: string) {
    const e = this.typed(key, "str");
    const n = (e ? parseInt(e.v, 10) : 0) + 1;
    this.data.set(key, { kind: "str", v: String(n), exp: e?.exp ?? null });
    return n;
  }
  async expireat(key: string, unixSeconds: number) {
    const e = this.live(key);
    if (e) e.exp = unixSeconds * 1000;
  }
  async keysWithPrefix(prefix: string) {
    return [...this.data.keys()].filter((k) => k.startsWith(prefix) && this.live(k));
  }
}

// ------------------------------------------------------------------ selection

declare global {
  // Survives Next.js dev hot-reloads and is shared across route bundles.
  var __santaKV: KV | undefined;
}

export function getKV(): KV {
  if (globalThis.__santaKV) return globalThis.__santaKV;

  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;

  if (url && token) {
    globalThis.__santaKV = new UpstashKV(new Redis({ url, token, automaticDeserialization: false }));
  } else {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_MEMORY_STORE !== "1") {
      throw new Error(
        "UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN are not set. " +
          "Set them, or set ALLOW_MEMORY_STORE=1 to use the (non-persistent, single-instance) in-memory store.",
      );
    }
    console.warn("[secret-santa] No Upstash credentials found: using the in-memory store (data resets on restart).");
    globalThis.__santaKV = new MemoryKV();
  }
  return globalThis.__santaKV;
}
