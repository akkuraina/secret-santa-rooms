import type {
  KeyRequestResponse,
  AssignmentResponse,
  CreateRoomResponse,
  ExclusionPair,
  InboxMessage,
  JoinResponse,
  RoomState,
} from "./types";
import type { Identity } from "./identity";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

interface CallOpts {
  method?: string;
  body?: unknown;
  admin?: string | null;
  me?: Identity | null;
}

async function call<T>(path: string, { method = "GET", body, admin, me }: CallOpts = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (admin) headers["x-admin-token"] = admin;
  if (me) {
    headers["x-participant-id"] = me.pid;
    headers["x-participant-token"] = me.token;
  }
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "Can't reach the North Pole. Check your connection.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}

const room = (code: string) => `/api/rooms/${encodeURIComponent(code)}`;

export const api = {
  createRoom: (input: { name: string; budget?: string; exchangeDate?: string }) =>
    call<CreateRoomResponse>("/api/rooms", { method: "POST", body: input }),

  getRoom: (code: string) => call<RoomState>(room(code)),

  join: (code: string, input: { name: string; publicKey: string }) =>
    call<JoinResponse>(`${room(code)}/join`, { method: "POST", body: input }),

  updateWishlist: (me: Identity, wishlist: string) =>
    call<{ ok: true }>(`${room(me.code)}/participants/${me.pid}`, { method: "PATCH", body: { wishlist }, me }),

  adminUpdateWishlist: (code: string, pid: string, wishlist: string, admin: string) =>
    call<{ ok: true }>(`${room(code)}/participants/${pid}`, { method: "PATCH", body: { wishlist }, admin }),

  requestNewKey: (code: string, participantId: string, publicKey: string) =>
    call<KeyRequestResponse>(`${room(code)}/keys`, { method: "POST", body: { participantId, publicKey } }),

  approveNewKey: (code: string, pid: string, publicKey: string, admin: string) =>
    call<{ ok: true }>(`${room(code)}/keys/${pid}`, { method: "POST", body: { publicKey }, admin }),

  declineNewKey: (code: string, pid: string, admin: string) =>
    call<{ ok: true }>(`${room(code)}/keys/${pid}`, { method: "DELETE", admin }),

  removeParticipant: (code: string, pid: string, admin: string) =>
    call<{ ok: true }>(`${room(code)}/participants/${pid}`, { method: "DELETE", admin }),

  setExclusions: (code: string, pairs: ExclusionPair[], admin: string) =>
    call<{ exclusions: ExclusionPair[] }>(`${room(code)}/exclusions`, { method: "PUT", body: { pairs }, admin }),

  draw: (
    code: string,
    body: { gifts: Record<string, string>; santas: Record<string, string>; redeal: boolean },
    admin: string,
  ) => call<{ ok: true; drawVersion: number }>(`${room(code)}/draw`, { method: "POST", body, admin }),

  roomAction: (code: string, action: "openSantaReveal" | "reopen", admin: string) =>
    call<RoomState>(room(code), { method: "PATCH", body: { action }, admin }),

  getAssignment: (me: Identity) => call<AssignmentResponse>(`${room(me.code)}/assignment`, { me }),

  sendMessage: (code: string, gifteeId: string, c: string) =>
    call<{ ok: true }>(`${room(code)}/messages`, { method: "POST", body: { gifteeId, c } }),

  getMessages: (me: Identity) => call<{ messages: InboxMessage[] }>(`${room(me.code)}/messages`, { me }),
};
