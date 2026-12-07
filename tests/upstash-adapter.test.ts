import { describe, expect, it } from "vitest";
import type { Redis } from "@upstash/redis";
import { UpstashKV, flatToRecord } from "../src/lib/server/kv";

describe("Upstash adapter", () => {
  it("normalises the flat-array HGETALL reply returned with automaticDeserialization: false", async () => {
    // This is the real wire shape that broke GET /api/rooms/:code in production.
    const fake = {
      hgetall: async () => ["abc123", '{"id":"abc123","name":"Bob"}', "def456", '{"id":"def456","name":"Cara"}'],
    } as unknown as Redis;
    const kv = new UpstashKV(fake);
    const all = await kv.hgetall("room:X:people");
    expect(Object.keys(all)).toEqual(["abc123", "def456"]);
    expect(JSON.parse(all.def456).name).toBe("Cara");
  });

  it("handles empty, null and object-shaped replies", () => {
    expect(flatToRecord([])).toEqual({});
    expect(flatToRecord(null)).toEqual({});
    expect(flatToRecord({ a: "1", b: { x: 1 } })).toEqual({ a: "1", b: '{"x":1}' });
  });
});
