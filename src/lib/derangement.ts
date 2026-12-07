/**
 * Draw logic. Runs in the admin's browser.
 *
 * Sattolo's algorithm produces a uniformly random *cyclic* permutation: every
 * person is in one big loop (A -> B -> C -> ... -> A). That guarantees nobody
 * draws themselves and there are no little closed sub-groups.
 */

export type RandomInt = (maxExclusive: number) => number;

/** Uniform integer in [0, maxExclusive) from crypto.getRandomValues, without modulo bias. */
export const secureRandomInt: RandomInt = (maxExclusive) => {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > 2 ** 32) {
    throw new RangeError("maxExclusive must be an integer in (0, 2^32]");
  }
  const buf = new Uint32Array(1);
  const limit = 2 ** 32 - (2 ** 32 % maxExclusive); // reject the biased tail
  for (;;) {
    globalThis.crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % maxExclusive;
  }
};

/** Returns a shuffled copy of `items` whose permutation is a single n-cycle. */
export function sattolo<T>(items: readonly T[], rand: RandomInt = secureRandomInt): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i); // j in [0, i) — strictly less than i, which is what makes it Sattolo
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export type Exclusion = readonly [string, string];

export class DrawImpossibleError extends Error {
  constructor() {
    super("Couldn't find a draw that respects all the exclusions. Try removing one.");
    this.name = "DrawImpossibleError";
  }
}

/** Exclusions are symmetric: [a, b] forbids a -> b and b -> a. */
function isExcluded(blocked: Set<string>, giver: string, giftee: string) {
  return blocked.has(`${giver}\u0000${giftee}`);
}

function buildBlocked(exclusions: readonly Exclusion[]) {
  const blocked = new Set<string>();
  for (const [a, b] of exclusions) {
    blocked.add(`${a}\u0000${b}`);
    blocked.add(`${b}\u0000${a}`);
  }
  return blocked;
}

/**
 * Returns a Map giver -> giftee forming one cycle through everyone, with no
 * excluded pairings. Retries Sattolo until the constraints hold.
 */
export function drawAssignments(
  ids: readonly string[],
  exclusions: readonly Exclusion[] = [],
  { rand = secureRandomInt, maxAttempts = 20_000 }: { rand?: RandomInt; maxAttempts?: number } = {},
): Map<string, string> {
  if (ids.length < 3) throw new Error("Need at least 3 people to draw names");
  if (new Set(ids).size !== ids.length) throw new Error("Duplicate participant ids");
  const blocked = buildBlocked(exclusions);

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const shuffled = sattolo(ids, rand);
    let ok = true;
    for (let i = 0; i < ids.length && ok; i++) {
      if (isExcluded(blocked, ids[i], shuffled[i])) ok = false;
    }
    if (ok) {
      const result = new Map<string, string>();
      ids.forEach((id, i) => result.set(id, shuffled[i]));
      return result;
    }
  }
  throw new DrawImpossibleError();
}

/** True if `assignment` is a permutation of its keys made of exactly one cycle. */
export function isSingleCycle(assignment: Map<string, string>): boolean {
  const n = assignment.size;
  if (n === 0) return false;
  const values = new Set(assignment.values());
  if (values.size !== n) return false;
  for (const v of values) if (!assignment.has(v)) return false;
  const start = assignment.keys().next().value as string;
  let cur = start;
  for (let steps = 1; steps <= n; steps++) {
    cur = assignment.get(cur)!;
    if (cur === start) return steps === n;
  }
  return false;
}
