import { getKV } from "./kv";
import { HttpError } from "./http";
import { generateRoomCode, randomToken, sha256Hex, verifyAgainstHash } from "./auth";
import {
  MAX_PARTICIPANTS,
  ROOM_TTL_SECONDS,
  type ExclusionPair,
  type InboxMessage,
  type PublicParticipant,
  type PublicRoom,
  type RoomState,
} from "../types";

/**
 * Redis layout (every key shares the room's absolute expiry, 30 days after creation):
 *
 *   room:{CODE}                 string  JSON RoomMeta
 *   room:{CODE}:people          hash    participantId -> JSON StoredParticipant
 *   room:{CODE}:gifts           hash    giverId  -> RSA ciphertext of {gifteeId, gifteeName} (giver's key)
 *   room:{CODE}:santas          hash    gifteeId -> RSA ciphertext of giverName (giftee's key)
 *   room:{CODE}:inbox:{giftee}  list    JSON InboxMessage (hybrid ciphertext to giftee's key)
 *   room:{CODE}:rekey           hash    participantId -> JSON PendingKey (lost-key requests awaiting the organiser)
 *
 * Nothing in here is a plaintext assignment or a private key.
 */

interface RoomMeta {
  code: string;
  name: string;
  budget: string | null;
  exchangeDate: string | null;
  createdAt: number;
  expiresAt: number; // ms
  adminHash: string;
  locked: boolean;
  drawVersion: number;
  drawnAt: number | null;
  santaRevealUnlocked: boolean;
  exclusions: ExclusionPair[];
  /** Optional so rooms stored before this field existed still load. */
  needsRedraw?: boolean;
}

interface PendingKey {
  publicKey: string;
  tokenHash: string;
  requestedAt: number;
}

interface StoredParticipant extends PublicParticipant {
  tokenHash: string;
}

const k = {
  meta: (c: string) => `room:${c}`,
  people: (c: string) => `room:${c}:people`,
  gifts: (c: string) => `room:${c}:gifts`,
  santas: (c: string) => `room:${c}:santas`,
  inbox: (c: string, id: string) => `room:${c}:inbox:${id}`,
  rekey: (c: string) => `room:${c}:rekey`,
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** The santa reveal opens at 00:00 UTC on the day after the exchange date. */
function santaRevealOpensAt(meta: RoomMeta): number | null {
  if (!meta.exchangeDate) return null;
  return Date.parse(`${meta.exchangeDate}T00:00:00Z`) + DAY_MS;
}

function isSantaRevealOpen(meta: RoomMeta, now = Date.now()): boolean {
  if (meta.drawVersion === 0) return false;
  if (meta.santaRevealUnlocked) return true;
  const at = santaRevealOpensAt(meta);
  return at !== null && now >= at;
}

function toPublicRoom(meta: RoomMeta): PublicRoom {
  return {
    code: meta.code,
    name: meta.name,
    budget: meta.budget,
    exchangeDate: meta.exchangeDate,
    createdAt: meta.createdAt,
    expiresAt: meta.expiresAt,
    locked: meta.locked,
    drawVersion: meta.drawVersion,
    drawnAt: meta.drawnAt,
    santaRevealOpen: isSantaRevealOpen(meta),
    santaRevealOpensAt: santaRevealOpensAt(meta),
    exclusions: meta.exclusions,
    needsRedraw: meta.drawVersion > 0 && !!meta.needsRedraw,
  };
}

function toPublicParticipant(p: StoredParticipant): PublicParticipant {
  return { id: p.id, name: p.name, publicKey: p.publicKey, wishlist: p.wishlist, joinedAt: p.joinedAt };
}

const expirySeconds = (meta: RoomMeta) => Math.floor(meta.expiresAt / 1000);

// ------------------------------------------------------------------ reads

async function loadMeta(code: string): Promise<RoomMeta> {
  const raw = await getKV().get(k.meta(code));
  if (!raw) throw new HttpError(404, "Room not found. It may have expired.");
  return JSON.parse(raw) as RoomMeta;
}

async function saveMeta(meta: RoomMeta) {
  await getKV().set(k.meta(meta.code), JSON.stringify(meta), { exat: expirySeconds(meta) });
}

async function loadPeople(code: string): Promise<StoredParticipant[]> {
  const all = await getKV().hgetall(k.people(code));
  return Object.values(all)
    .map((v) => JSON.parse(v) as StoredParticipant)
    .sort((a, b) => a.joinedAt - b.joinedAt);
}

export async function getRoomState(code: string): Promise<RoomState> {
  const [meta, people, pending] = await Promise.all([loadMeta(code), loadPeople(code), loadPendingKeys(code)]);
  const ids = new Set(people.map((p) => p.id));
  const keyRequests = Object.entries(pending)
    .filter(([pid]) => ids.has(pid))
    .map(([participantId, r]) => ({ participantId, publicKey: r.publicKey, requestedAt: r.requestedAt }))
    .sort((a, b) => a.requestedAt - b.requestedAt);
  return { room: toPublicRoom(meta), participants: people.map(toPublicParticipant), keyRequests };
}

async function loadPendingKeys(code: string): Promise<Record<string, PendingKey>> {
  const all = await getKV().hgetall(k.rekey(code));
  return Object.fromEntries(Object.entries(all).map(([pid, v]) => [pid, JSON.parse(v) as PendingKey]));
}

/**
 * Lost-key recovery, step 1: someone on a new device asks to take over their spot with a fresh key.
 * Nothing changes until the organiser approves (after checking the emoji fingerprint with them).
 */
export async function requestNewKey(code: string, participantId: string, publicKey: string) {
  const kv = getKV();
  const meta = await loadMeta(code);
  const people = await loadPeople(code);
  if (!people.some((p) => p.id === participantId)) throw new HttpError(404, "That elf isn't in this room.");
  if (people.some((p) => p.publicKey === publicKey)) throw new HttpError(409, "That key is already in this room.");
  const participantToken = randomToken(24);
  const pending: PendingKey = { publicKey, tokenHash: sha256Hex(participantToken), requestedAt: Date.now() };
  await kv.hset(k.rekey(code), { [participantId]: JSON.stringify(pending) });
  await kv.expireat(k.rekey(code), expirySeconds(meta));
  return { participantToken };
}

/** Lost-key recovery, step 2 (organiser): swap in the new key. After a draw, a redraw is then needed. */
export async function approveNewKey(meta: RoomMeta, participantId: string, publicKey: string) {
  const kv = getKV();
  const code = meta.code;
  const raw = await kv.hget(k.rekey(code), participantId);
  if (!raw) throw new HttpError(404, "That request is gone. Ask them to send it again.");
  const pending = JSON.parse(raw) as PendingKey;
  // Make sure the organiser approves the exact key whose fingerprint they checked.
  if (pending.publicKey !== publicKey) throw new HttpError(409, "They sent a newer request. Check the fingerprint again.");
  const participant = await getParticipant(code, participantId);
  const updated: StoredParticipant = { ...participant, publicKey: pending.publicKey, tokenHash: pending.tokenHash };
  await kv.hset(k.people(code), { [participantId]: JSON.stringify(updated) });
  await kv.hdel(k.rekey(code), participantId);
  if (meta.drawVersion > 0 && !meta.needsRedraw) await saveMeta({ ...meta, needsRedraw: true });
}

export async function declineNewKey(meta: RoomMeta, participantId: string) {
  await getKV().hdel(k.rekey(meta.code), participantId);
}

// ------------------------------------------------------------------ auth helpers

export async function requireAdmin(req: Request, code: string): Promise<RoomMeta> {
  const meta = await loadMeta(code);
  if (!verifyAgainstHash(req.headers.get("x-admin-token"), meta.adminHash)) {
    throw new HttpError(403, "Only the room's organiser can do that.");
  }
  return meta;
}

export async function requireParticipant(req: Request, code: string): Promise<StoredParticipant> {
  const id = req.headers.get("x-participant-id");
  const token = req.headers.get("x-participant-token");
  if (!id || !token || id.length > 24) throw new HttpError(401, "Who goes there? Please rejoin the room.");
  const raw = await getKV().hget(k.people(code), id);
  if (!raw) throw new HttpError(401, "You're not in this room (any more).");
  const p = JSON.parse(raw) as StoredParticipant;
  if (!verifyAgainstHash(token, p.tokenHash)) throw new HttpError(401, "Who goes there? Please rejoin the room.");
  return p;
}

// ------------------------------------------------------------------ writes

export async function createRoom(input: {
  name: string;
  budget: string | null;
  exchangeDate: string | null;
}): Promise<{ code: string; adminToken: string }> {
  const kv = getKV();
  const adminToken = randomToken(32);
  const now = Date.now();
  const expiresAt = now + ROOM_TTL_SECONDS * 1000;

  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateRoomCode();
    const meta: RoomMeta = {
      code,
      name: input.name,
      budget: input.budget,
      exchangeDate: input.exchangeDate,
      createdAt: now,
      expiresAt,
      adminHash: sha256Hex(adminToken),
      locked: false,
      drawVersion: 0,
      drawnAt: null,
      santaRevealUnlocked: false,
      exclusions: [],
    };
    // NX so we never clobber an existing room on a code collision.
    if (await kv.set(k.meta(code), JSON.stringify(meta), { nx: true, exat: expirySeconds(meta) })) {
      return { code, adminToken };
    }
  }
  throw new HttpError(503, "Couldn't find a free room code. Please try again.");
}

export async function joinRoom(
  code: string,
  input: { name: string; publicKey: string },
): Promise<{ participantId: string; participantToken: string }> {
  const kv = getKV();
  const meta = await loadMeta(code);
  if (meta.locked) throw new HttpError(409, "Names have already been drawn. This room is closed to new elves.");

  const people = await loadPeople(code);
  if (people.length >= MAX_PARTICIPANTS) throw new HttpError(409, `This room is full (${MAX_PARTICIPANTS} max).`);
  if (people.some((p) => p.name.toLocaleLowerCase() === input.name.toLocaleLowerCase())) {
    throw new HttpError(409, "Someone with that name already joined. Try adding an initial.");
  }
  if (people.some((p) => p.publicKey === input.publicKey)) {
    throw new HttpError(409, "That key is already in this room.");
  }

  const participantId = randomToken(9); // 12 base64url chars
  const participantToken = randomToken(24);
  const stored: StoredParticipant = {
    id: participantId,
    name: input.name,
    publicKey: input.publicKey,
    wishlist: "",
    joinedAt: Date.now(),
    tokenHash: sha256Hex(participantToken),
  };
  await kv.hset(k.people(code), { [participantId]: JSON.stringify(stored) });
  await kv.expireat(k.people(code), expirySeconds(meta));

  // Re-check after writing to close races with a concurrent draw or a burst of joins.
  const [after, count] = await Promise.all([loadMeta(code), kv.hlen(k.people(code))]);
  if (after.locked || count > MAX_PARTICIPANTS) {
    await kv.hdel(k.people(code), participantId);
    throw new HttpError(409, after.locked ? "Names were just drawn. This room is now closed." : "This room just filled up.");
  }
  return { participantId, participantToken };
}

export async function getParticipant(code: string, participantId: string): Promise<StoredParticipant> {
  const raw = await getKV().hget(k.people(code), participantId);
  if (!raw) throw new HttpError(404, "That elf isn't in this room.");
  return JSON.parse(raw) as StoredParticipant;
}

export async function updateWishlist(code: string, participant: StoredParticipant, wishlist: string) {
  const kv = getKV();
  const updated: StoredParticipant = { ...participant, wishlist };
  await kv.hset(k.people(code), { [participant.id]: JSON.stringify(updated) });
}

export async function removeParticipant(meta: RoomMeta, participantId: string) {
  if (meta.locked) throw new HttpError(409, "You can't remove people after the draw. Reopen the room first.");
  await getKV().hdel(k.people(meta.code), participantId);
  const exclusions = meta.exclusions.filter(([a, b]) => a !== participantId && b !== participantId);
  if (exclusions.length !== meta.exclusions.length) await saveMeta({ ...meta, exclusions });
}

export async function setExclusions(meta: RoomMeta, pairs: ExclusionPair[]) {
  if (meta.locked) throw new HttpError(409, "Exclusions can't change after the draw. Reopen the room first.");
  const ids = new Set((await loadPeople(meta.code)).map((p) => p.id));
  const seen = new Set<string>();
  const clean: ExclusionPair[] = [];
  for (const [a, b] of pairs) {
    if (!ids.has(a) || !ids.has(b)) throw new HttpError(400, "One of those people isn't in the room.");
    const key = [a, b].sort().join(":");
    if (!seen.has(key)) {
      seen.add(key);
      clean.push([a, b]);
    }
  }
  await saveMeta({ ...meta, exclusions: clean });
  return clean;
}

export async function saveDraw(
  meta: RoomMeta,
  draw: { gifts: Record<string, string>; santas: Record<string, string>; redeal: boolean },
) {
  const kv = getKV();
  if (meta.drawVersion > 0 && !draw.redeal) {
    throw new HttpError(409, "Names have already been drawn. Use “Re-deal” if you really want to start over.");
  }

  // Lock first so no one can slip in while we verify the participant set.
  const wasLocked = meta.locked;
  if (!wasLocked) await saveMeta({ ...meta, locked: true });

  const ids = (await loadPeople(meta.code)).map((p) => p.id).sort();
  const same = (r: Record<string, string>) => {
    const keys = Object.keys(r).sort();
    return keys.length === ids.length && keys.every((id, i) => id === ids[i]);
  };
  if (ids.length < 3 || !same(draw.gifts) || !same(draw.santas)) {
    if (!wasLocked) await saveMeta({ ...meta, locked: false });
    throw new HttpError(409, "The guest list changed while drawing. Please try again.");
  }

  // Replace any previous deal, including anonymous notes meant for the old giftees.
  await kv.del(k.gifts(meta.code), k.santas(meta.code), ...ids.map((id) => k.inbox(meta.code, id)));
  await kv.hset(k.gifts(meta.code), draw.gifts);
  await kv.hset(k.santas(meta.code), draw.santas);
  await kv.expireat(k.gifts(meta.code), expirySeconds(meta));
  await kv.expireat(k.santas(meta.code), expirySeconds(meta));

  const next: RoomMeta = {
    ...meta,
    locked: true,
    drawVersion: meta.drawVersion + 1,
    drawnAt: Date.now(),
    santaRevealUnlocked: false,
    needsRedraw: false,
  };
  await saveMeta(next);
  return next.drawVersion;
}

export async function reopenRoom(meta: RoomMeta) {
  const kv = getKV();
  const inboxes = await kv.keysWithPrefix(`room:${meta.code}:inbox:`);
  await kv.del(k.gifts(meta.code), k.santas(meta.code), ...inboxes);
  await saveMeta({ ...meta, locked: false, drawVersion: 0, drawnAt: null, santaRevealUnlocked: false, needsRedraw: false });
}

export async function openSantaReveal(meta: RoomMeta) {
  if (meta.drawVersion === 0) throw new HttpError(409, "Draw names first!");
  await saveMeta({ ...meta, santaRevealUnlocked: true });
}

export async function getAssignment(code: string, participantId: string) {
  const kv = getKV();
  const meta = await loadMeta(code);
  const gift = meta.drawVersion > 0 ? await kv.hget(k.gifts(code), participantId) : null;
  const santa = isSantaRevealOpen(meta) ? await kv.hget(k.santas(code), participantId) : null;
  return { drawVersion: meta.drawVersion, gift, santa };
}

// ------------------------------------------------------------------ anonymous notes

const MAX_INBOX = 50;

/** Stored under the giftee only. The sender's identity is never recorded. */
export async function postMessage(code: string, gifteeId: string, ciphertext: string) {
  const kv = getKV();
  const meta = await loadMeta(code);
  if (meta.drawVersion === 0) throw new HttpError(409, "Notes open up once names are drawn.");
  if (!(await kv.hget(k.people(code), gifteeId))) throw new HttpError(404, "That person isn't in this room.");
  const hour = 60 * 60 * 1000;
  const msg: InboxMessage = { c: ciphertext, at: Math.floor(Date.now() / hour) * hour };
  const key = k.inbox(code, gifteeId);
  await kv.lpush(key, JSON.stringify(msg));
  await kv.ltrim(key, 0, MAX_INBOX - 1);
  await kv.expireat(key, expirySeconds(meta));
}

export async function getMessages(code: string, participantId: string): Promise<InboxMessage[]> {
  const raw = await getKV().lrange(k.inbox(code, participantId), 0, MAX_INBOX - 1);
  return raw.map((r) => JSON.parse(r) as InboxMessage);
}
