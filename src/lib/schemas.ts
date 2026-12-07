import { z } from "zod";
import { MAX_PARTICIPANTS, RSA_CIPHERTEXT_LENGTH } from "./limits";

export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
export const ROOM_CODE_LENGTH = 6;
export const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`), "That doesn't look like a room code");

const noControlChars = (s: string) => !/\p{Cc}/u.test(s);
const singleLine = (max: number, label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} can't be empty`)
    .max(max, `${label} must be ${max} characters or fewer`)
    .refine(noControlChars, `${label} contains invalid characters`);

export const personNameSchema = singleLine(40, "Name");
export const roomNameSchema = singleLine(60, "Room name");

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD date")
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), "That date doesn't exist");

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer`)
    .refine(noControlChars, `${label} contains invalid characters`)
    .transform((s) => (s === "" ? null : s))
    .nullish()
    .transform((v) => v ?? null);

export const createRoomSchema = z.object({
  name: roomNameSchema,
  budget: optionalText(30, "Budget"),
  exchangeDate: z
    .union([isoDate, z.literal("")])
    .nullish()
    .transform((v) => (v ? v : null)),
});

export const base64UrlSchema = z.string().regex(/^[A-Za-z0-9_-]+$/, "Invalid encoding");
export const participantIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,24}$/, "Invalid participant id");

export const joinSchema = z.object({
  name: personNameSchema,
  // SPKI for RSA-2048 is 294 bytes = 392 base64url chars; allow a little slack.
  publicKey: base64UrlSchema.min(380).max(420),
});

export const keyRequestSchema = z.object({
  participantId: participantIdSchema,
  publicKey: base64UrlSchema.min(380).max(420),
});

export const approveKeySchema = z.object({
  publicKey: base64UrlSchema.min(380).max(420),
});

export const wishlistSchema = z.object({
  wishlist: z
    .string()
    .max(500, "Keep your wishlist under 500 characters")
    .transform((s) => s.replace(/\r\n/g, "\n").trim()),
});

export const exclusionsSchema = z.object({
  pairs: z
    .array(z.tuple([participantIdSchema, participantIdSchema]))
    .max(50)
    .refine((pairs) => pairs.every(([a, b]) => a !== b), "Someone can't be excluded from themselves"),
});

const cipherSchema = base64UrlSchema.length(RSA_CIPHERTEXT_LENGTH, "Bad ciphertext");
const cipherMap = z
  .record(participantIdSchema, cipherSchema)
  .refine((r) => Object.keys(r).length <= MAX_PARTICIPANTS, "Too many entries");

export const drawSchema = z.object({
  gifts: cipherMap,
  santas: cipherMap,
  redeal: z.boolean().default(false),
});

export const roomSettingsSchema = z.object({
  action: z.enum(["openSantaReveal", "reopen"]),
});

export const messageSchema = z.object({
  gifteeId: participantIdSchema,
  // "v1.<wrapped key 342>.<iv 16>.<ciphertext>" — 500 chars of text is at most ~2KB of UTF-8.
  c: z.string().regex(/^v1\.[A-Za-z0-9_-]{342}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,2800}$/, "Bad message"),
});

export const MESSAGE_MAX_CHARS = 500;
