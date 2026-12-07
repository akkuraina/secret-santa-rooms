import { drawAssignments, type Exclusion } from "./derangement";
import { encryptGift, encryptSanta, importPublicKey } from "./crypto";

export interface DrawParticipant {
  id: string;
  name: string;
  publicKey: string;
}

export interface EncryptedDraw {
  /** giverId -> giftee {id, name}, encrypted to the giver's public key */
  gifts: Record<string, string>;
  /** gifteeId -> giver name, encrypted to the giftee's public key */
  santas: Record<string, string>;
}

/**
 * Runs the whole draw in the admin's browser and returns ONLY ciphertexts.
 *
 * The plaintext mapping lives in local variables for the duration of this
 * function and is never returned, rendered, logged or sent anywhere.
 */
export async function performDraw(
  participants: readonly DrawParticipant[],
  exclusions: readonly Exclusion[],
): Promise<EncryptedDraw> {
  const byId = new Map(participants.map((p) => [p.id, p]));
  const keys = new Map<string, CryptoKey>();
  for (const p of participants) keys.set(p.id, await importPublicKey(p.publicKey));

  const mapping = drawAssignments(
    participants.map((p) => p.id),
    exclusions.filter(([a, b]) => byId.has(a) && byId.has(b)),
  );

  const gifts: Record<string, string> = {};
  const santas: Record<string, string> = {};
  for (const [giverId, gifteeId] of mapping) {
    const giver = byId.get(giverId)!;
    const giftee = byId.get(gifteeId)!;
    gifts[giverId] = await encryptGift(keys.get(giverId)!, { id: giftee.id, name: giftee.name });
    santas[gifteeId] = await encryptSanta(keys.get(gifteeId)!, giver.name);
  }
  mapping.clear();
  return { gifts, santas };
}
