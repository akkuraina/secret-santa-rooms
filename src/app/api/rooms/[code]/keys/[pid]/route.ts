import { approveKeySchema, participantIdSchema } from "@/lib/schemas";
import { HttpError, json, parseCode, readBody, route } from "@/lib/server/http";
import { LIMITS, rateLimit } from "@/lib/server/ratelimit";
import { approveNewKey, declineNewKey, requireAdmin } from "@/lib/server/rooms";

type Ctx = { params: Promise<{ code: string; pid: string }> };

async function parsePid(params: Ctx["params"]) {
  const { pid } = await params;
  if (!participantIdSchema.safeParse(pid).success) throw new HttpError(404, "Not found.");
  return pid;
}

/** Organiser approves a lost-key request. The body names the exact key they verified. */
export const POST = route<Ctx>(async (req, { params }) => {
  const code = await parseCode(params);
  const pid = await parsePid(params);
  await rateLimit(req, LIMITS.write);
  const meta = await requireAdmin(req, code);
  const { publicKey } = await readBody(req, approveKeySchema);
  await approveNewKey(meta, pid, publicKey);
  return json({ ok: true });
});

/** Organiser declines a lost-key request. */
export const DELETE = route<Ctx>(async (req, { params }) => {
  const code = await parseCode(params);
  const pid = await parsePid(params);
  await rateLimit(req, LIMITS.write);
  const meta = await requireAdmin(req, code);
  await declineNewKey(meta, pid);
  return json({ ok: true });
});
