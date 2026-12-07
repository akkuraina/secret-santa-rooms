import { exclusionsSchema } from "@/lib/schemas";
import { json, parseCode, readBody, route } from "@/lib/server/http";
import { LIMITS, rateLimit } from "@/lib/server/ratelimit";
import { requireAdmin, setExclusions } from "@/lib/server/rooms";

type Ctx = { params: Promise<{ code: string }> };

/** Replace the "these two shouldn't draw each other" pairs. Admin only, before the draw. */
export const PUT = route<Ctx>(async (req, { params }) => {
  const code = await parseCode(params);
  await rateLimit(req, LIMITS.write);
  const meta = await requireAdmin(req, code);
  const { pairs } = await readBody(req, exclusionsSchema);
  return json({ exclusions: await setExclusions(meta, pairs) });
});
