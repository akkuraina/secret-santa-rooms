import { isValidPublicKey } from "@/lib/crypto";
import { joinSchema } from "@/lib/schemas";
import { HttpError, json, parseCode, readBody, route } from "@/lib/server/http";
import { LIMITS, rateLimit } from "@/lib/server/ratelimit";
import { joinRoom } from "@/lib/server/rooms";
import type { JoinResponse } from "@/lib/types";

type Ctx = { params: Promise<{ code: string }> };

/** Join with a name and an RSA-OAEP public key. The private key never comes here. */
export const POST = route<Ctx>(async (req, { params }) => {
  const code = await parseCode(params);
  await rateLimit(req, LIMITS.join);
  const input = await readBody(req, joinSchema);
  if (!(await isValidPublicKey(input.publicKey))) {
    throw new HttpError(400, "Your browser sent an unusable key. Please try an up-to-date browser.");
  }
  const res: JoinResponse = await joinRoom(code, input);
  return json(res, 201);
});
