import { describe, expect, it } from "vitest";
import {
  DrawImpossibleError,
  drawAssignments,
  isSingleCycle,
  sattolo,
  secureRandomInt,
} from "../src/lib/derangement";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

describe("secureRandomInt", () => {
  it("stays in range", () => {
    for (let i = 0; i < 2000; i++) {
      const v = secureRandomInt(7);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(7);
    }
  });
  it("rejects bad bounds", () => {
    expect(() => secureRandomInt(0)).toThrow();
    expect(() => secureRandomInt(1.5)).toThrow();
  });
});

describe("sattolo", () => {
  it("returns a permutation of the input without mutating it", () => {
    const input = ids(10);
    const copy = input.slice();
    const out = sattolo(input);
    expect(input).toEqual(copy);
    expect(out.slice().sort()).toEqual(copy.slice().sort());
  });

  it("never maps anyone to themselves and always forms a single cycle", () => {
    for (let n = 3; n <= 20; n++) {
      for (let run = 0; run < 200; run++) {
        const people = ids(n);
        const result = drawAssignments(people);
        for (const [giver, giftee] of result) expect(giftee).not.toBe(giver);
        expect(isSingleCycle(result)).toBe(true);
        expect(new Set(result.values()).size).toBe(n);
      }
    }
  });

  it("produces every one of the (n-1)! cycles, roughly uniformly", () => {
    // n = 4 has 3! = 6 distinct cyclic permutations.
    const counts = new Map<string, number>();
    const runs = 12_000;
    for (let i = 0; i < runs; i++) {
      const key = sattolo(["a", "b", "c", "d"]).join("");
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(6);
    for (const c of counts.values()) {
      expect(c).toBeGreaterThan(runs / 6 * 0.85);
      expect(c).toBeLessThan(runs / 6 * 1.15);
    }
  });
});

describe("drawAssignments with exclusions", () => {
  it("respects exclusion pairs in both directions", () => {
    const people = ids(8);
    const exclusions = [
      ["p0", "p1"],
      ["p2", "p3"],
      ["p4", "p5"],
    ] as const;
    for (let run = 0; run < 500; run++) {
      const result = drawAssignments(people, exclusions);
      expect(isSingleCycle(result)).toBe(true);
      for (const [a, b] of exclusions) {
        expect(result.get(a)).not.toBe(b);
        expect(result.get(b)).not.toBe(a);
      }
    }
  });

  it("throws a friendly error when exclusions are impossible", () => {
    // With 3 people there are only two cycles (a>b>c>a and a>c>b>a);
    // each contains an a<->b edge, so excluding a/b is unsatisfiable.
    expect(() => drawAssignments(["a", "b", "c"], [["a", "b"]], { maxAttempts: 200 })).toThrow(
      DrawImpossibleError,
    );
  });

  it("rejects rooms that are too small or contain duplicates", () => {
    expect(() => drawAssignments(["a", "b"])).toThrow();
    expect(() => drawAssignments(["a", "a", "b"])).toThrow();
  });
});

describe("isSingleCycle", () => {
  it("detects split cycles and fixed points", () => {
    expect(isSingleCycle(new Map([["a", "b"], ["b", "a"], ["c", "d"], ["d", "c"]]))).toBe(false);
    expect(isSingleCycle(new Map([["a", "a"], ["b", "c"], ["c", "b"]]))).toBe(false);
    expect(isSingleCycle(new Map([["a", "b"], ["b", "c"], ["c", "a"]]))).toBe(true);
  });
});
