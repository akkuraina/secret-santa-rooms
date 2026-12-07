import type { NextRequest } from "next/server";
import type { z } from "zod";
import { roomCodeSchema } from "../schemas";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

const NO_STORE = { "Cache-Control": "no-store" };

export function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, { status, headers: { ...NO_STORE, ...headers } });
}

type Handler<C> = (req: NextRequest, ctx: C) => Promise<Response>;

/**
 * Wraps a route handler: turns HttpErrors into JSON responses.
 *
 * Deliberately logs NOTHING about the request (no bodies, no headers, no
 * params) — only the error class name for unexpected failures. Draw and
 * reveal payloads must never end up in logs.
 */
export function route<C>(fn: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      return await fn(req, ctx);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status, err.headers);
      console.error("[secret-santa] unhandled error:", err instanceof Error ? err.name : "unknown");
      return json({ error: "Something went wrong at the North Pole. Please try again." }, 500);
    }
  };
}

const MAX_BODY_BYTES = 32 * 1024;

export async function readBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.output<S>> {
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) throw new HttpError(413, "That request is too big.");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new HttpError(400, "Invalid JSON.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid input.");
  return parsed.data;
}

export async function parseCode(params: Promise<{ code: string }>): Promise<string> {
  const { code } = await params;
  const parsed = roomCodeSchema.safeParse(code);
  if (!parsed.success) throw new HttpError(404, "Room not found.");
  return parsed.data;
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return req.headers.get("x-real-ip") ?? "local";
}
