import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { MemoryKV } from "../src/lib/server/kv";
import * as createRoute from "../src/app/api/rooms/route";
import * as roomRoute from "../src/app/api/rooms/[code]/route";
import * as joinRoute from "../src/app/api/rooms/[code]/join/route";
import * as participantRoute from "../src/app/api/rooms/[code]/participants/[pid]/route";
import * as exclusionsRoute from "../src/app/api/rooms/[code]/exclusions/route";
import * as drawRoute from "../src/app/api/rooms/[code]/draw/route";
import * as assignmentRoute from "../src/app/api/rooms/[code]/assignment/route";
import * as messagesRoute from "../src/app/api/rooms/[code]/messages/route";
import {
  decryptGift,
  decryptSanta,
  exportPublicKey,
  generateKeyPair,
  hybridDecrypt,
  hybridEncrypt,
  importPublicKey,
} from "../src/lib/crypto";
import { performDraw } from "../src/lib/draw";
import type { RoomState } from "../src/lib/types";

let kv: MemoryKV;
beforeEach(() => {
  kv = new MemoryKV();
  globalThis.__santaKV = kv;
});

function req(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(`http://test.local${url}`, {
    method,
    headers: { "content-type": "application/json", "x-forwarded-for": "1.2.3.4", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const ctx = <P extends Record<string, string>>(p: P) => ({ params: Promise.resolve(p) });

async function createRoom() {
  const res = await createRoute.POST(req("POST", "/api/rooms", { name: "Elf Party", budget: "$20" }), undefined as never);
  expect(res.status).toBe(201);
  return (await res.json()) as { code: string; adminToken: string };
}

async function join(code: string, name: string) {
  const kp = await generateKeyPair();
  const publicKey = await exportPublicKey(kp.publicKey);
  const res = await joinRoute.POST(req("POST", `/api/rooms/${code}/join`, { name, publicKey }), ctx({ code }));
  expect(res.status).toBe(201);
  const body = (await res.json()) as { participantId: string; participantToken: string };
  return { name, kp, publicKey, id: body.participantId, token: body.participantToken };
}

async function state(code: string): Promise<RoomState> {
  return (await roomRoute.GET(req("GET", `/api/rooms/${code}`), ctx({ code }))).json();
}

describe("full API flow", () => {
  it("create -> join -> draw -> reveal -> notes -> santa reveal, storing only ciphertext", async () => {
    const { code, adminToken } = await createRoom();
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);

    // The admin token itself is never stored, only its hash.
    const metaRaw = (await kv.get(`room:${code}`))!;
    expect(metaRaw).not.toContain(adminToken);

    const people = [];
    for (const n of ["Rudolph", "Dasher", "Cupid", "Comet"]) people.push(await join(code, n));

    // Duplicate names rejected
    const dup = await joinRoute.POST(
      req("POST", `/api/rooms/${code}/join`, { name: "rudolph", publicKey: people[1].publicKey }),
      ctx({ code }),
    );
    expect(dup.status).toBe(409);

    // Wishlist: only the owner can edit
    const wl = await participantRoute.PATCH(
      req("PATCH", `/api/rooms/${code}/participants/${people[1].id}`, { wishlist: "Carrots 🥕" }, {
        "x-participant-id": people[1].id,
        "x-participant-token": people[1].token,
      }),
      ctx({ code, pid: people[1].id }),
    );
    expect(wl.status).toBe(200);
    const forged = await participantRoute.PATCH(
      req("PATCH", `/api/rooms/${code}/participants/${people[1].id}`, { wishlist: "coal" }, {
        "x-participant-id": people[0].id,
        "x-participant-token": people[0].token,
      }),
      ctx({ code, pid: people[1].id }),
    );
    expect(forged.status).toBe(403);

    // ...or the organiser can edit anyone's, without touching their key or token
    const before = JSON.parse((await kv.hget(`room:${code}:people`, people[2].id))!);
    const byAdmin = await participantRoute.PATCH(
      req("PATCH", `/api/rooms/${code}/participants/${people[2].id}`, { wishlist: "Books 📚" }, { "x-admin-token": adminToken }),
      ctx({ code, pid: people[2].id }),
    );
    expect(byAdmin.status).toBe(200);
    const after = JSON.parse((await kv.hget(`room:${code}:people`, people[2].id))!);
    expect(after).toEqual({ ...before, wishlist: "Books 📚" });
    const badAdmin = await participantRoute.PATCH(
      req("PATCH", `/api/rooms/${code}/participants/${people[2].id}`, { wishlist: "coal" }, { "x-admin-token": "nope" }),
      ctx({ code, pid: people[2].id }),
    );
    expect(badAdmin.status).toBe(403);

    // Exclusions: admin only
    const pair = [[people[0].id, people[1].id]];
    expect((await exclusionsRoute.PUT(req("PUT", `/api/rooms/${code}/exclusions`, { pairs: pair }), ctx({ code }))).status).toBe(403);
    expect(
      (await exclusionsRoute.PUT(req("PUT", `/api/rooms/${code}/exclusions`, { pairs: pair }, { "x-admin-token": adminToken }), ctx({ code }))).status,
    ).toBe(200);

    // Draw in "the admin's browser"
    const s = await state(code);
    expect(s.participants).toHaveLength(4);
    expect(s.participants.find((p) => p.name === "Dasher")!.wishlist).toBe("Carrots 🥕");
    expect(JSON.stringify(s)).not.toContain("tokenHash");
    const draw = await performDraw(s.participants, s.room.exclusions);

    const noAuth = await drawRoute.POST(req("POST", `/api/rooms/${code}/draw`, { ...draw, redeal: false }), ctx({ code }));
    expect(noAuth.status).toBe(403);
    const ok = await drawRoute.POST(
      req("POST", `/api/rooms/${code}/draw`, { ...draw, redeal: false }, { "x-admin-token": adminToken }),
      ctx({ code }),
    );
    expect(ok.status).toBe(200);

    // Second draw without redeal is rejected
    const again = await drawRoute.POST(
      req("POST", `/api/rooms/${code}/draw`, { ...draw, redeal: false }, { "x-admin-token": adminToken }),
      ctx({ code }),
    );
    expect(again.status).toBe(409);

    // Room is locked to new joins
    const late = await joinRoute.POST(
      req("POST", `/api/rooms/${code}/join`, { name: "Vixen", publicKey: people[0].publicKey.replace(/.$/, "A") }),
      ctx({ code }),
    );
    expect(late.status).toBe(409);

    // Nothing the server stored contains a plaintext name in the gift/santa hashes
    const gifts = await kv.hgetall(`room:${code}:gifts`);
    const santas = await kv.hgetall(`room:${code}:santas`);
    for (const v of [...Object.values(gifts), ...Object.values(santas)]) {
      for (const p of people) expect(v).not.toContain(p.name);
    }

    // Each person fetches only their own ciphertext and decrypts it
    const mapping = new Map<string, string>();
    for (const p of people) {
      const res = await assignmentRoute.GET(
        req("GET", `/api/rooms/${code}/assignment`, undefined, { "x-participant-id": p.id, "x-participant-token": p.token }),
        ctx({ code }),
      );
      const a = (await res.json()) as { gift: string; santa: string | null };
      expect(a.santa).toBeNull(); // not open yet
      const gift = await decryptGift(p.kp.privateKey, a.gift);
      expect(gift.id).not.toBe(p.id);
      mapping.set(p.id, gift.id);
    }
    expect(mapping.get(people[0].id)).not.toBe(people[1].id);
    expect(mapping.get(people[1].id)).not.toBe(people[0].id);

    // Bad token can't fetch anyone's assignment
    const bad = await assignmentRoute.GET(
      req("GET", `/api/rooms/${code}/assignment`, undefined, { "x-participant-id": people[0].id, "x-participant-token": "nope" }),
      ctx({ code }),
    );
    expect(bad.status).toBe(401);

    // Anonymous note from Rudolph to their giftee
    const gifteeId = mapping.get(people[0].id)!;
    const giftee = people.find((p) => p.id === gifteeId)!;
    const c = await hybridEncrypt(await importPublicKey(giftee.publicKey), "Psst, what size socks?");
    const sent = await messagesRoute.POST(req("POST", `/api/rooms/${code}/messages`, { gifteeId, c }), ctx({ code }));
    expect(sent.status).toBe(201);
    const inbox = (await (
      await messagesRoute.GET(
        req("GET", `/api/rooms/${code}/messages`, undefined, { "x-participant-id": giftee.id, "x-participant-token": giftee.token }),
        ctx({ code }),
      )
    ).json()) as { messages: { c: string }[] };
    expect(inbox.messages).toHaveLength(1);
    expect(await hybridDecrypt(giftee.kp.privateKey, inbox.messages[0].c)).toBe("Psst, what size socks?");
    // The stored note mentions neither the sender's id nor name
    const stored = await kv.lrange(`room:${code}:inbox:${gifteeId}`, 0, -1);
    expect(stored.join()).not.toContain(people[0].id);

    // Santa reveal: admin opens it early, giftee learns who their santa was
    const open = await roomRoute.PATCH(
      req("PATCH", `/api/rooms/${code}`, { action: "openSantaReveal" }, { "x-admin-token": adminToken }),
      ctx({ code }),
    );
    expect(open.status).toBe(200);
    const res = await assignmentRoute.GET(
      req("GET", `/api/rooms/${code}/assignment`, undefined, { "x-participant-id": giftee.id, "x-participant-token": giftee.token }),
      ctx({ code }),
    );
    const { santa } = (await res.json()) as { santa: string };
    expect(await decryptSanta(giftee.kp.privateKey, santa)).toBe("Rudolph");

    // Re-deal is allowed when explicit, and clears old notes
    const s2 = await state(code);
    const redraw = await performDraw(s2.participants, s2.room.exclusions);
    const redeal = await drawRoute.POST(
      req("POST", `/api/rooms/${code}/draw`, { ...redraw, redeal: true }, { "x-admin-token": adminToken }),
      ctx({ code }),
    );
    expect(redeal.status).toBe(200);
    expect((await state(code)).room.drawVersion).toBe(2);
    expect((await state(code)).room.santaRevealOpen).toBe(false);
    expect(await kv.lrange(`room:${code}:inbox:${gifteeId}`, 0, -1)).toHaveLength(0);
  });

  it("rejects draws with a too-small room and validates input", async () => {
    const { code, adminToken } = await createRoom();
    await join(code, "A");
    await join(code, "B");
    const s = await state(code);
    const fake = Object.fromEntries(s.participants.map((p) => [p.id, "A".repeat(342)]));
    const res = await drawRoute.POST(
      req("POST", `/api/rooms/${code}/draw`, { gifts: fake, santas: fake }, { "x-admin-token": adminToken }),
      ctx({ code }),
    );
    expect(res.status).toBe(409);
    expect((await state(code)).room.locked).toBe(false); // unlocked again after the failed attempt

    const badName = await joinRoute.POST(req("POST", `/api/rooms/${code}/join`, { name: "", publicKey: "x" }), ctx({ code }));
    expect(badName.status).toBe(400);
    const missing = await roomRoute.GET(req("GET", "/api/rooms/ZZZZZZ"), ctx({ code: "ZZZZZZ" }));
    expect(missing.status).toBe(404);
    const invalid = await roomRoute.GET(req("GET", "/api/rooms/hi"), ctx({ code: "hi" }));
    expect(invalid.status).toBe(404);
  });

  it("caps rooms at 20 people", async () => {
    const { code } = await createRoom();
    for (let i = 0; i < 20; i++) await join(code, `Elf ${i}`);
    const kp = await generateKeyPair();
    const res = await joinRoute.POST(
      req("POST", `/api/rooms/${code}/join`, { name: "One Too Many", publicKey: await exportPublicKey(kp.publicKey) }),
      ctx({ code }),
    );
    expect(res.status).toBe(409);
  });

  it("rate-limits joins", async () => {
    const { code } = await createRoom();
    const kp = await generateKeyPair();
    const publicKey = await exportPublicKey(kp.publicKey);
    let limited = false;
    for (let i = 0; i < 250 && !limited; i++) {
      const res = await joinRoute.POST(req("POST", `/api/rooms/${code}/join`, { name: `x${i}`, publicKey }), ctx({ code }));
      if (res.status === 429) limited = true;
    }
    expect(limited).toBe(true);
  });

  it("sets a 30-day expiry on room keys", async () => {
    const { code } = await createRoom();
    const s = await state(code);
    const days = (s.room.expiresAt - s.room.createdAt) / 86_400_000;
    expect(days).toBe(30);
  });
});
