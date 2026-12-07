import { beforeAll, describe, expect, it } from "vitest";
import {
  RSA_CIPHERTEXT_B64_LENGTH,
  decryptGift,
  decryptSanta,
  exportPrivateKey,
  exportPublicKey,
  fromBase64Url,
  generateKeyPair,
  hybridDecrypt,
  hybridEncrypt,
  importPrivateKey,
  importPublicKey,
  isValidPublicKey,
  keyFingerprint,
  rsaDecrypt,
  rsaEncrypt,
  toBase64Url,
  encryptGift,
} from "../src/lib/crypto";
import { performDraw } from "../src/lib/draw";
import { isSingleCycle } from "../src/lib/derangement";

let alice: CryptoKeyPair;
let bob: CryptoKeyPair;

beforeAll(async () => {
  [alice, bob] = await Promise.all([generateKeyPair(), generateKeyPair()]);
});

describe("base64url", () => {
  it("round-trips arbitrary bytes", () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    expect(Array.from(fromBase64Url(toBase64Url(bytes)))).toEqual(Array.from(bytes));
  });
});

describe("RSA-OAEP round trip", () => {
  it("encrypts with the public key and decrypts with the private key", async () => {
    const ct = await rsaEncrypt(alice.publicKey, "Rudolph 🦌");
    expect(ct).toHaveLength(RSA_CIPHERTEXT_B64_LENGTH);
    expect(await rsaDecrypt(alice.privateKey, ct)).toBe("Rudolph 🦌");
  });

  it("survives export/import through localStorage-style strings", async () => {
    const pub = await importPublicKey(await exportPublicKey(alice.publicKey));
    const priv = await importPrivateKey(await exportPrivateKey(alice.privateKey));
    const ct = await encryptGift(pub, { id: "abc123", name: "Dasher" });
    expect(await decryptGift(priv, ct)).toEqual({ id: "abc123", name: "Dasher" });
  });

  it("cannot be decrypted with someone else's key", async () => {
    const ct = await rsaEncrypt(alice.publicKey, "secret");
    await expect(rsaDecrypt(bob.privateKey, ct)).rejects.toThrow();
  });

  it("uses randomised padding (same plaintext -> different ciphertext)", async () => {
    const a = await rsaEncrypt(alice.publicKey, "same");
    const b = await rsaEncrypt(alice.publicKey, "same");
    expect(a).not.toBe(b);
  });

  it("fits the longest allowed name in a single RSA block", async () => {
    const longName = "😀".repeat(20); // 40 UTF-16 units, 80 UTF-8 bytes
    const ct = await encryptGift(alice.publicKey, { id: "x".repeat(16), name: longName });
    expect((await decryptGift(alice.privateKey, ct)).name).toBe(longName);
    const quoted = '"'.repeat(40); // worst case for JSON escaping
    const ct2 = await encryptGift(alice.publicKey, { id: "x".repeat(16), name: quoted });
    expect((await decryptGift(alice.privateKey, ct2)).name).toBe(quoted);
  });

  it("rejects plaintext that is too long", async () => {
    await expect(rsaEncrypt(alice.publicKey, "x".repeat(191))).rejects.toThrow(/too long/);
  });
});

describe("hybrid encryption for notes", () => {
  it("round-trips long messages", async () => {
    const note = "Merry Christmas! ".repeat(30);
    const ct = await hybridEncrypt(bob.publicKey, note);
    expect(await hybridDecrypt(bob.privateKey, ct)).toBe(note);
    await expect(hybridDecrypt(alice.privateKey, ct)).rejects.toThrow();
  });
});

describe("public key validation and fingerprints", () => {
  it("accepts RSA-OAEP 2048 keys and rejects junk", async () => {
    expect(await isValidPublicKey(await exportPublicKey(alice.publicKey))).toBe(true);
    expect(await isValidPublicKey("not-a-key")).toBe(false);
  });

  it("gives stable 4-emoji fingerprints", async () => {
    const pk = await exportPublicKey(alice.publicKey);
    const fp = await keyFingerprint(pk);
    expect(fp).toBe(await keyFingerprint(pk));
    expect(Array.from(new Intl.Segmenter().segment(fp))).toHaveLength(4);
  });
});

describe("full draw (admin browser) -> reveal (participant browser)", () => {
  it("every participant decrypts exactly one valid giftee and the giftee can unmask them", async () => {
    const names = ["Rudolph", "Dasher", "Cupid", "Comet", "Blitzen"];
    const people = await Promise.all(
      names.map(async (name, i) => {
        const kp = await generateKeyPair();
        return { id: `id${i}`, name, kp, publicKey: await exportPublicKey(kp.publicKey) };
      }),
    );
    const { gifts, santas } = await performDraw(people, [["id1", "id2"]]);

    expect(Object.keys(gifts).sort()).toEqual(people.map((p) => p.id).sort());
    expect(Object.keys(santas).sort()).toEqual(people.map((p) => p.id).sort());

    const mapping = new Map<string, string>();
    for (const p of people) {
      const gift = await decryptGift(p.kp.privateKey, gifts[p.id]);
      expect(gift.id).not.toBe(p.id);
      expect(gift.name).toBe(people.find((q) => q.id === gift.id)!.name);
      mapping.set(p.id, gift.id);

      // The giftee can decrypt who their santa was.
      const giftee = people.find((q) => q.id === gift.id)!;
      expect(await decryptSanta(giftee.kp.privateKey, santas[giftee.id])).toBe(p.name);
    }
    expect(isSingleCycle(mapping)).toBe(true);
    expect(mapping.get("id1")).not.toBe("id2");
    expect(mapping.get("id2")).not.toBe("id1");
  });
});
