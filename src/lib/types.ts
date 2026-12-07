/** Shapes shared between the API and the browser. Nothing secret lives here. */

export type ExclusionPair = [string, string];

export interface PublicRoom {
  code: string;
  name: string;
  budget: string | null;
  exchangeDate: string | null; // YYYY-MM-DD
  createdAt: number;
  expiresAt: number;
  locked: boolean;
  drawVersion: number; // 0 = not drawn yet; bumps on every (re)deal
  drawnAt: number | null;
  santaRevealOpen: boolean;
  santaRevealOpensAt: number | null;
  exclusions: ExclusionPair[];
  /** True when someone's key was replaced after the draw: their envelope can't be opened until a redraw. */
  needsRedraw: boolean;
}

/** Someone who lost their key asked to replace it. Waits for the organiser's approval. */
export interface KeyRequest {
  participantId: string;
  publicKey: string; // the proposed new SPKI key, base64url
  requestedAt: number;
}

export interface PublicParticipant {
  id: string;
  name: string;
  publicKey: string; // SPKI, base64url
  wishlist: string;
  joinedAt: number;
}

export interface RoomState {
  room: PublicRoom;
  participants: PublicParticipant[];
  keyRequests: KeyRequest[];
}

export interface KeyRequestResponse {
  participantToken: string;
}

export interface CreateRoomResponse {
  code: string;
  adminToken: string;
}

export interface JoinResponse {
  participantId: string;
  participantToken: string;
}

export interface AssignmentResponse {
  drawVersion: number;
  gift: string | null;
  santa: string | null; // only present once the santa reveal is open
}

export interface InboxMessage {
  /** hybrid ciphertext, encrypted to the giftee's public key */
  c: string;
  /** rounded to the hour so timing says less about who sent it */
  at: number;
}

export const MAX_PARTICIPANTS = 20;
export const MIN_PARTICIPANTS = 3;
export const ROOM_TTL_SECONDS = 30 * 24 * 60 * 60;
