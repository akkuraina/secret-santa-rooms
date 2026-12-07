import { messageSchema } from "@/lib/schemas";
import { json, parseCode, readBody, route } from "@/lib/server/http";
import { LIMITS, rateLimit } from "@/lib/server/ratelimit";
import { getMessages, postMessage, requireParticipant } from "@/lib/server/rooms";

type Ctx = { params: Promise<{ code: string }> };

/**
 * Send an anonymous note to a giftee. Deliberately unauthenticated: making
 * the sender prove who they are would tell the server who sent it.
 * The note is encrypted in the browser to the giftee's public key.
 */
export const POST = route<Ctx>(async (req, { params }) => {
  const code = await parseCode(params);
  await rateLimit(req, LIMITS.message);
  const { gifteeId, c } = await readBody(req, messageSchema);
  await postMessage(code, gifteeId, c);
  return json({ ok: true }, 201);
});

/** Read notes addressed to you (still encrypted; your browser decrypts them). */
export const GET = route<Ctx>(async (req, { params }) => {
  const code = await parseCode(params);
  await rateLimit(req, LIMITS.reveal);
  const me = await requireParticipant(req, code);
  return json({ messages: await getMessages(code, me.id) });
});
