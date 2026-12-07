import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { MemoryKV } from "../src/lib/server/kv";
import * as createRoute from "../src/app/api/rooms/route";
import * as roomRoute from "../src/app/api/rooms/[code]/route";
import * as joinRoute from "../src/app/api/rooms/[code]/join/route";
import * as drawRoute from "../src/app/api/rooms/[code]/draw/route";
import * as assignmentRoute from "../src/app/api/rooms/[code]/assignment/route";
import * as keysRoute from "../src/app/api/rooms/[code]/keys/route";
import * as keyRoute from "../src/app/api/rooms/[code]/keys/[pid]/route";
import { decryptGift, exportPublicKey, generateKeyPair } from "../src/lib/crypto";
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
    headers: { "content-type": "application/json", "x-forwarded-for": "5.6.7.8", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const ctx = <P extends Record<string, string>>(p: P) => ({ params: Promise.resolve(p) });

async function state(code: string): Promise<RoomState> {
  return (await roomRoute.GET(req("GET", `/api/rooms/${code}`), ctx({ code }))).json();
}

async function newKey() {
  const kp = await generateKeyPair();
  return { kp, publicKey: await exportPublicKey(kp.publicKey) };
}

async function draw(code: string, admin: string, redeal: boolean) {
  const s = await state(code);
  const enc = await performDraw(s.participants, []);
  return drawRoute.POST(req("POST", `/api/rooms/${code}/draw`, { ...enc, redeal }, { "x-admin-token": admin }), ctx({ code }));
}

describe("lost-key recovery", () => {
  it("request -> organiser approves -> redraw lets the new device open its envelope", async () => {
    const created = await createRoute.POST(req("POST", "/api/rooms", { name: "Party" }), undefined as never);
    const { code, adminToken } = (await created.json()) as { code: string; adminToken: string };
    const people: { name: string; kp: CryptoKeyPair; publicKey: string; id: string; token: string }[] = [];
    for (const name of ["A", "B", "C"]) {
      const { kp, publicKey } = await newKey();
      const res = await joinRoute.POST(req("POST", `/api/rooms/${code}/join`, { name, publicKey }), ctx({ code }));
      const body = (await res.json()) as { participantId: string; participantToken: string };
      people.push({ name, kp, publicKey, id: body.participantId, token: body.participantToken });
    }
    expect((await draw(code, adminToken, false)).status).toBe(200);

    // A lost their key. A new device asks for a fresh one.
    const fresh = await newKey();
    const asked = await keysRoute.POST(
      req("POST", `/api/rooms/${code}/keys`, { participantId: people[0].id, publicKey: fresh.publicKey }),
      ctx({ code }),
    );
    expect(asked.status).toBe(201);
    const { participantToken } = (await asked.json()) as { participantToken: string };

    let s = await state(code);
    expect(s.keyRequests).toEqual([expect.objectContaining({ participantId: people[0].id, publicKey: fresh.publicKey })]);
    // Nothing changes before approval
    expect(s.participants[0].publicKey).toBe(people[0].publicKey);
    expect(s.room.needsRedraw).toBe(false);

    const approve = (headers: Record<string, string>, publicKey = fresh.publicKey) =>
      keyRoute.POST(
        req("POST", `/api/rooms/${code}/keys/${people[0].id}`, { publicKey }, headers),
        ctx({ code, pid: people[0].id }),
      );
    // Only the organiser, and only for the exact key they checked
    expect((await approve({})).status).toBe(403);
    expect((await approve({ "x-admin-token": adminToken }, people[1].publicKey)).status).toBe(409);
    expect((await approve({ "x-admin-token": adminToken })).status).toBe(200);

    s = await state(code);
    expect(s.keyRequests).toEqual([]);
    expect(s.participants.find((p) => p.id === people[0].id)!.publicKey).toBe(fresh.publicKey);
    expect(s.room.needsRedraw).toBe(true);
    expect(s.participants).toHaveLength(3); // nobody removed

    const fetchGift = (token: string) =>
      assignmentRoute.GET(
        req("GET", `/api/rooms/${code}/assignment`, undefined, { "x-participant-id": people[0].id, "x-participant-token": token }),
        ctx({ code }),
      );
    expect((await fetchGift(people[0].token)).status).toBe(401); // old device's token retired

    expect((await draw(code, adminToken, true)).status).toBe(200);
    s = await state(code);
    expect(s.room.needsRedraw).toBe(false);
    expect(s.room.drawVersion).toBe(2);

    const res = await fetchGift(participantToken);
    expect(res.status).toBe(200);
    const { gift } = (await res.json()) as { gift: string };
    const payload = await decryptGift(fresh.kp.privateKey, gift);
    expect(payload.id).not.toBe(people[0].id);
  });

  it("organiser can decline, and unknown people can't request", async () => {
    const created = await createRoute.POST(req("POST", "/api/rooms", { name: "Party" }), undefined as never);
    const { code, adminToken } = (await created.json()) as { code: string; adminToken: string };
    const { publicKey } = await newKey();
    const res = await joinRoute.POST(req("POST", `/api/rooms/${code}/join`, { name: "A", publicKey }), ctx({ code }));
    const { participantId } = (await res.json()) as { participantId: string };

    const fresh = await newKey();
    const ghost = await keysRoute.POST(
      req("POST", `/api/rooms/${code}/keys`, { participantId: "nobody_here_1", publicKey: fresh.publicKey }),
      ctx({ code }),
    );
    expect(ghost.status).toBe(404);

    await keysRoute.POST(req("POST", `/api/rooms/${code}/keys`, { participantId, publicKey: fresh.publicKey }), ctx({ code }));
    expect((await state(code)).keyRequests).toHaveLength(1);
    const declined = await keyRoute.DELETE(
      req("DELETE", `/api/rooms/${code}/keys/${participantId}`, undefined, { "x-admin-token": adminToken }),
      ctx({ code, pid: participantId }),
    );
    expect(declined.status).toBe(200);
    const s = await state(code);
    expect(s.keyRequests).toEqual([]);
    expect(s.participants[0].publicKey).toBe(publicKey);
  });

  it("rooms stored before this feature (no needsRedraw field) still load", async () => {
    const created = await createRoute.POST(req("POST", "/api/rooms", { name: "Old" }), undefined as never);
    const { code } = (await created.json()) as { code: string };
    const meta = JSON.parse((await kv.get(`room:${code}`))!);
    delete meta.needsRedraw;
    await kv.set(`room:${code}`, JSON.stringify(meta));
    const s = await state(code);
    expect(s.room.needsRedraw).toBe(false);
    expect(s.keyRequests).toEqual([]);
  });
});
