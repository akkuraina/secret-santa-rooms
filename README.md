# 🎁 Secret Santa Rooms

A cosy, mobile-first Secret Santa app. Friends join a room on their phones, the organiser taps **Draw names**, and each person
privately sees exactly one giftee. **The server and whoever runs it never see who got whom.** Assignments are encrypted in
the organiser's browser and can only be decrypted on each giver's own device.

- Next.js 16 (App Router) + TypeScript + Tailwind v4, deployable to Vercel
- Upstash Redis for storage (automatic in-memory mock for local dev)
- WebCrypto in the browser for every bit of cryptography
- Lobby updates by polling every 2 s (10 s after the draw); no websockets

---

## Quick start

```bash
npm install
npm run dev          # http://localhost:3000, uses the in-memory store
npm test             # unit + API integration tests (vitest)
```

### Try the whole flow on one machine: seed mode

Open **http://localhost:3000/dev** and tap **Seed a test room**. It creates a room with five fake elves (Rudolph, Dasher,
Cupid, Comet, Blitzen), each with a real key pair, and some wishlists. You get:

- **Open as organiser**: join as yourself if you like, then draw names.
- **Open as <elf>**: opens that elf's personal link in a new tab. These dev links store the identity in
  `sessionStorage`, so each tab can be a different elf side by side.

Seed mode uses the normal public API, so it exercises exactly the same code paths as real use. `/dev` returns 404 in
production builds unless `NEXT_PUBLIC_ENABLE_DEV_SEED=1`.

> **Testing on a real phone over Wi-Fi:** WebCrypto only works in a *secure context* (https or localhost). Opening
> `http://192.168.x.x:3000` on a phone shows a "needs a secure connection" message. Use a Vercel preview deploy or a
> tunnel (e.g. `cloudflared tunnel --url http://localhost:3000`) instead.

---

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | In production | Upstash REST credentials. `KV_REST_API_URL` / `KV_REST_API_TOKEN` (set by Vercel's Upstash integration) also work. |
| `ALLOW_MEMORY_STORE=1` | No | Let a production build fall back to the in-memory store. Without Upstash and without this flag, production API calls fail loudly rather than silently losing data. |
| `NEXT_PUBLIC_ENABLE_DEV_SEED=1` | No | Expose `/dev` in a production build (e.g. on a preview deploy). |

Copy `.env.example` to `.env.local` to set them locally.

## Deploy to Vercel

1. Push this folder to a Git repo and **Import** it in Vercel (framework preset: Next.js; no build settings needed).
2. In the project, open **Storage → Create / Connect → Upstash (Redis)** and connect a database. This injects the
   `KV_REST_API_*` variables. Or create a database at [console.upstash.com](https://console.upstash.com) and add
   `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` yourself.
3. Deploy. Share `https://your-app.vercel.app`.

Polling cost: each open lobby makes ~2 Redis commands every 2 s. A 20-person room left open for an hour is roughly
70k commands, so check your Upstash plan if you host many big parties.

---

## How it works

1. **Create:** the server makes a 6-character code (alphabet without 0/O/1/I/L) and a 256-bit admin token. The token is
   returned once and stored in the creator's `localStorage`. The server keeps only its SHA-256 hash and checks it in
   constant time.
2. **Join:** your browser generates an **RSA-OAEP 2048 / SHA-256** key pair. Only the public key and your name are
   uploaded, and the server validates the key. The private key stays in `localStorage`. **Copy my personal link** puts it in
   the URL fragment (`#key=…`). Browsers never send fragments to servers, and the app strips the fragment from the address
   bar as soon as it reads it. You also get a participant token (hashed server-side) so only you can edit your wishlist or
   fetch your envelope.
3. **Lobby:** names, wishlists (visible to the room) and an emoji **key fingerprint** for each person. The organiser can
   edit anyone's wishlist and remove people before the draw.
4. **Draw** (in the organiser's browser, `src/lib/draw.ts`): fetch public keys → **Sattolo's algorithm** with
   `crypto.getRandomValues` (rejection-sampled, so no modulo bias) builds one big gift-giving loop → for each giver, encrypt `{gifteeId, gifteeName}` to the **giver's** key, and encrypt the
   giver's name to the **giftee's** key (for the later Santa reveal) → POST only ciphertexts. The plaintext mapping is
   never rendered, logged or sent. The server locks the room and refuses a second draw.
5. **Reveal:** your browser fetches only your own ciphertext, decrypts it locally, and shows it behind a
   **press-and-hold** gift box that closes itself after 10 s (or as soon as the tab is hidden).
6. **Anonymous notes:** encrypted in the sender's browser to the giftee's public key (AES-256-GCM + RSA-OAEP key wrap),
   stored only under the giftee's id, with the timestamp rounded to the hour. The send endpoint is deliberately
   unauthenticated, because proving who you are would tell the server who sent the note.
7. **Lost your key?** Your key lives in the browser you joined from. Closing the tab is fine, but a different
   browser, device, incognito window or cleared site data means it's gone. On the new device, pick your name under
   **Lost your key?**: your browser makes a fresh key pair and sends only the public half as a *request*. The organiser
   checks the emoji fingerprint with you and approves, which swaps in your new key (and retires the old device). If names
   were already drawn, the organiser then taps **Redraw names**. The old envelope can't be opened by anyone, so
   everyone gets a fresh one (and a possibly new giftee). Nobody is removed.
8. **Reveal your Santa:** the server releases the giftee-encrypted Santa name from 00:00 UTC the day after the exchange
   date.

### What the server stores (Redis, all keys expire 30 days after room creation)

| Key | Contents |
| --- | --- |
| `room:{CODE}` | name, budget, date, admin-token **hash**, locked flag, draw version, exclusion pairs |
| `room:{CODE}:people` | per participant: id, name, **public** key, wishlist, participant-token **hash** |
| `room:{CODE}:gifts` | giverId → RSA ciphertext (only the giver can decrypt) |
| `room:{CODE}:santas` | gifteeId → RSA ciphertext of the giver's name (only the giftee can decrypt) |
| `room:{CODE}:inbox:{gifteeId}` | encrypted anonymous notes |
| `room:{CODE}:rekey` | pending lost-key requests: proposed **public** key + participant-token **hash** |
| `rl:*` | short-lived rate-limit counters (per IP) |

Never stored: private keys, plaintext assignments, raw admin/participant tokens.

### Hardening

- zod validation on every request body and route param; 32 KB body cap; names have no control characters.
- Rate limits per IP: create 10/h, join 20/10 min, reveal/notes-read 30/min, notes-send 15/10 min, admin writes 60/min.
  They're 10× looser in development.
- Room size capped at 20, re-checked after each write to close races. Joins after the draw are rejected, re-checked after
  writing in case a draw happens at the same moment.
- Route handlers never log requests. The only server log line is an unexpected error's class name.
- `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `nosniff`; room pages are `noindex`.

---

## Trust model (please read)

**What this protects against:** a curious or compromised *database* or *server operator* reading the stored data. Every
assignment in Redis is RSA-encrypted to a key that only exists on participants' devices. Someone with full access to the
Redis instance, the logs and the server learns who is in the room and their wishlists, but **not who drew whom**.

**What it does not protect against:**

- **Malicious code.** You trust the JavaScript the server sends to your browser. An operator who wanted to cheat could
  ship modified JS that leaks the plaintext during the draw, or leaks private keys. This is true of every web-delivered
  end-to-end-encrypted app. **Ideally the person who taps "Draw" is not the person who deployed the app.** That person
  doesn't see the result either, but their browser holds it for a moment while encrypting.
- **Key substitution.** The organiser's browser trusts the server for everyone's public key. A malicious server could
  swap in its own keys. The 4-emoji **key fingerprints** let the group catch this: on the call, everyone reads out the
  emoji next to their own name and checks it matches what the organiser's screen shows. (16 bits is a sanity check,
  not a cryptographic guarantee.)
- **Lost-key approvals.** The organiser decides who gets a replacement key, so a careless or malicious organiser
  could approve an impostor for someone's spot (before a redraw). Always check the emoji fingerprint by voice.
- **Forged envelopes.** Public keys are public, so the server could also *create* fake ciphertexts (e.g. tell two people
  to buy for the same person). It still can't *read* the real ones.
- **Metadata.** The server sees names, wishlists, IP addresses and request timing. Anonymous notes hide the sender's
  identity in storage, but the server sees the sending IP at request time (it is not stored).
- **Device access.** Anyone with your unlocked phone, or your personal link, can see your giftee. Treat the link
  like a password.

---

## Project layout

```
src/
  lib/
    crypto.ts         WebCrypto: RSA-OAEP keys, encrypt/decrypt, hybrid notes, fingerprints (isomorphic)
    derangement.ts    secure random ints, Sattolo, draw with exclusions, cycle check
    draw.ts           the admin-browser draw → ciphertexts only
    identity.ts       localStorage/sessionStorage identity, personal & admin links, fragment handling
    api.ts            typed fetch client
    schemas.ts        zod schemas (shared by client and server)
    types.ts          shared types and limits
    server/           kv.ts (Upstash + in-memory), rooms.ts (data model), auth.ts, http.ts, ratelimit.ts
  app/
    page.tsx                 home: create / join
    room/[code]/page.tsx     the room (client-rendered)
    dev/page.tsx             seed mode
    api/rooms/...            route handlers
  components/                theme (Snow, StringLights), room UI, confetti
tests/
  derangement.test.ts        no self-assignment, single cycle, uniformity, exclusions, impossible cases
  crypto.test.ts             RSA round trip, wrong-key failure, hybrid notes, full draw→decrypt round trip
  api-flow.test.ts           real route handlers against the in-memory store: create → join → draw → reveal → notes → santa
```

## Scripts

| | |
| --- | --- |
| `npm run dev` | dev server |
| `npm run build` / `npm start` | production build / server |
| `npm test` | vitest (all tests) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
