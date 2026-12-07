import { participantIdSchema, wishlistSchema } from "@/lib/schemas";
import { HttpError, json, parseCode, readBody, route } from "@/lib/server/http";
import { LIMITS, rateLimit } from "@/lib/server/ratelimit";
import { getParticipant, removeParticipant, requireAdmin, requireParticipant, updateWishlist } from "@/lib/server/rooms";

type Ctx = { params: Promise<{ code: string; pid: string }> };

/** Update a wishlist: your own (participant token) or anyone's (organiser token). */
export const PATCH = route<Ctx>(async (req, { params }) => {
  const code = await parseCode(params);
  const { pid } = await params;
  if (!participantIdSchema.safeParse(pid).success) throw new HttpError(404, "Not found.");
  await rateLimit(req, LIMITS.write);
  let target;
  if (req.headers.get("x-admin-token")) {
    await requireAdmin(req, code);
    target = await getParticipant(code, pid);
  } else {
    target = await requireParticipant(req, code);
    if (target.id !== pid) throw new HttpError(403, "You can only edit your own wishlist.");
  }
  const { wishlist } = await readBody(req, wishlistSchema);
  await updateWishlist(code, target, wishlist);
  return json({ ok: true });
});

/** Admin removes someone before the draw (e.g. a duplicate join). */
export const DELETE = route<Ctx>(async (req, { params }) => {
  const code = await parseCode(params);
  const { pid } = await params;
  if (!participantIdSchema.safeParse(pid).success) throw new HttpError(404, "Not found.");
  await rateLimit(req, LIMITS.write);
  const meta = await requireAdmin(req, code);
  await removeParticipant(meta, pid);
  return json({ ok: true });
});
