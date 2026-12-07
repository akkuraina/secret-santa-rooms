import { roomSettingsSchema } from "@/lib/schemas";
import { json, parseCode, readBody, route } from "@/lib/server/http";
import { LIMITS, rateLimit } from "@/lib/server/ratelimit";
import { getRoomState, openSantaReveal, reopenRoom, requireAdmin } from "@/lib/server/rooms";

type Ctx = { params: Promise<{ code: string }> };

/** Public lobby state, polled every couple of seconds. Contains no secrets. */
export const GET = route<Ctx>(async (_req, { params }) => {
  const code = await parseCode(params);
  return json(await getRoomState(code));
});

/** Admin actions on the room as a whole. */
export const PATCH = route<Ctx>(async (req, { params }) => {
  const code = await parseCode(params);
  await rateLimit(req, LIMITS.write);
  const meta = await requireAdmin(req, code);
  const { action } = await readBody(req, roomSettingsSchema);
  if (action === "openSantaReveal") await openSantaReveal(meta);
  if (action === "reopen") await reopenRoom(meta);
  return json(await getRoomState(code));
});
