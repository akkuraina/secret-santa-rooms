import { createRoomSchema } from "@/lib/schemas";
import { json, readBody, route } from "@/lib/server/http";
import { LIMITS, rateLimit } from "@/lib/server/ratelimit";
import { createRoom } from "@/lib/server/rooms";
import type { CreateRoomResponse } from "@/lib/types";

/** Create a room. The admin token is returned exactly once; only its hash is stored. */
export const POST = route(async (req) => {
  await rateLimit(req, LIMITS.create);
  const input = await readBody(req, createRoomSchema);
  const res: CreateRoomResponse = await createRoom(input);
  return json(res, 201);
});
