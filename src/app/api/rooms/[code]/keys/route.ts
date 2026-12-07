import { isValidPublicKey } from "@/lib/crypto";
import { keyRequestSchema } from "@/lib/schemas";
import { HttpError, json, parseCode, readBody, route } from "@/lib/server/http";
import { LIMITS, rateLimit } from "@/lib/server/ratelimit";
import { requestNewKey } from "@/lib/server/rooms";
import type { KeyRequestResponse } from "@/lib/types";

type Ctx = { params: Promise<{ code: string }> };

/**
 * "I lost my key": propose a fresh public key for your spot. It takes effect only once the
 * organiser approves it, after checking the emoji fingerprint with you.
 */
export const POST = route<Ctx>(async (req, { params }) => {
  const code = await parseCode(params);
  await rateLimit(req, LIMITS.join);
  const { participantId, publicKey } = await readBody(req, keyRequestSchema);
  if (!(await isValidPublicKey(publicKey))) {
    throw new HttpError(400, "Your browser sent an unusable key. Please try an up-to-date browser.");
  }
  const res: KeyRequestResponse = await requestNewKey(code, participantId, publicKey);
  return json(res, 201);
});
