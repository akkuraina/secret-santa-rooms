import { json, parseCode, route } from "@/lib/server/http";
import { LIMITS, rateLimit } from "@/lib/server/ratelimit";
import { getAssignment, requireParticipant } from "@/lib/server/rooms";
import type { AssignmentResponse } from "@/lib/types";

type Ctx = { params: Promise<{ code: string }> };

/**
 * Returns the caller's OWN ciphertext(s) only, authenticated by their
 * participant token. Decryption happens in their browser. Never log responses.
 */
export const GET = route<Ctx>(async (req, { params }) => {
  const code = await parseCode(params);
  await rateLimit(req, LIMITS.reveal);
  const me = await requireParticipant(req, code);
  const res: AssignmentResponse = await getAssignment(code, me.id);
  return json(res);
});
