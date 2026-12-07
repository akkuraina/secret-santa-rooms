import { drawSchema } from "@/lib/schemas";
import { json, parseCode, readBody, route } from "@/lib/server/http";
import { LIMITS, rateLimit } from "@/lib/server/ratelimit";
import { requireAdmin, saveDraw } from "@/lib/server/rooms";

type Ctx = { params: Promise<{ code: string }> };

/**
 * Receives ONLY ciphertexts produced in the admin's browser.
 * The server cannot decrypt them. Never log this request's body.
 */
export const POST = route<Ctx>(async (req, { params }) => {
  const code = await parseCode(params);
  await rateLimit(req, LIMITS.write);
  const meta = await requireAdmin(req, code);
  const body = await readBody(req, drawSchema);
  const drawVersion = await saveDraw(meta, body);
  return json({ ok: true, drawVersion });
});
