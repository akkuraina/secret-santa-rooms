import { getKV } from "./kv";
import { HttpError, clientIp } from "./http";

export interface Limit {
  bucket: string;
  max: number;
  windowSeconds: number;
}

export const LIMITS = {
  create: { bucket: "create", max: 10, windowSeconds: 3600 },
  join: { bucket: "join", max: 20, windowSeconds: 600 },
  reveal: { bucket: "reveal", max: 30, windowSeconds: 60 },
  message: { bucket: "msg", max: 15, windowSeconds: 600 },
  write: { bucket: "write", max: 60, windowSeconds: 60 },
} satisfies Record<string, Limit>;

/** Fixed-window limiter keyed by IP. Throws 429 when exceeded. */
export async function rateLimit(req: Request, limit: Limit): Promise<void> {
  const kv = getKV();
  const now = Math.floor(Date.now() / 1000);
  const window = Math.floor(now / limit.windowSeconds);
  // Looser limits during local development so the seed tool can't trip them.
  const max = process.env.NODE_ENV === "production" ? limit.max : limit.max * 10;
  const key = `rl:${limit.bucket}:${clientIp(req)}:${window}`;
  const count = await kv.incr(key);
  if (count === 1) await kv.expireat(key, (window + 1) * limit.windowSeconds + 5);
  if (count > max) {
    const retry = (window + 1) * limit.windowSeconds - now;
    throw new HttpError(429, "Whoa there, reindeer! Too many requests, try again in a moment.", {
      "Retry-After": String(retry),
    });
  }
}
