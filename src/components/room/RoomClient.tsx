"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import {
  adminLink,
  clearIdentity,
  consumeFragment,
  stripFragment,
  forgetRoom,
  inviteLink,
  loadAdminToken,
  loadIdentity,
  personalLink,
  type Identity,
} from "@/lib/identity";
import { MIN_PARTICIPANTS, type RoomState } from "@/lib/types";
import { DrawButton } from "./DrawButton";
import { GiftReveal } from "./GiftReveal";
import { useAssignment, useFingerprints, useRoom } from "./hooks";
import { JoinForm } from "./JoinForm";
import { KeyRequests, PendingKey, RecoverKey } from "./KeyRecovery";
import { Inbox, SendNote } from "./Notes";
import { Participants } from "./Participants";
import { SantaReveal } from "./SantaReveal";
import { WishlistEditor } from "./WishlistEditor";
import { Button, Card, CopyButton, ErrorNote, Hand, Spinner, plural } from "../ui";

const freshKey = (code: string) => `ssr:fresh:${code}`;

function hasWebCrypto() {
  return typeof window !== "undefined" && window.isSecureContext && !!window.crypto?.subtle;
}

export default function RoomClient({ code }: { code: string }) {
  // Order matters: read any #key / #admin fragment before loading from storage.
  const [restored] = useState(() => consumeFragment(code));
  const [me, setMe] = useState<Identity | null>(() => loadIdentity(code));
  const [admin] = useState<string | null>(() => loadAdminToken(code));
  const [fresh, setFresh] = useState(() => {
    try {
      return sessionStorage.getItem(freshKey(code)) === "1";
    } catch {
      return false;
    }
  });
  const [cryptoOk] = useState(hasWebCrypto);
  useEffect(stripFragment, []);

  const { state, error, notFound, refresh } = useRoom(code);
  const drawVersion = state?.room.drawVersion ?? 0;
  const myRecord = me ? state?.participants.find((p) => p.id === me.pid) : undefined;
  // A device whose key isn't the live one for this person (waiting for approval, or replaced elsewhere).
  const keyInactive = !!me && !!myRecord && myRecord.publicKey !== me.pk;
  const assignment = useAssignment(keyInactive ? null : me, drawVersion, state?.room.santaRevealOpen ?? false);
  const fingerprints = useFingerprints(state?.participants);

  if (!cryptoOk) {
    return (
      <Card tone="berry">
        <h1 className="text-xl font-semibold">This page needs a secure connection 🔒</h1>
        <p className="mt-2">
          Your browser only allows the encryption we use on <strong>https://</strong> pages (or localhost). Open the
          room via its https link, or try an up-to-date browser.
        </p>
      </Card>
    );
  }

  if (notFound) {
    return (
      <Card className="text-center">
        <p className="text-5xl" aria-hidden>
          🌨️
        </p>
        <h1 className="mt-2 text-2xl font-semibold">Room {code} not found</h1>
        <p className="mt-1 text-cocoa-soft">Check the code, or it may have melted away (rooms last 30 days).</p>
        <Link href="/" className="mt-4 inline-block font-semibold text-berry underline" onClick={() => forgetRoom(code)}>
          Back to the North Pole
        </Link>
      </Card>
    );
  }

  if (!state) {
    return (
      <Card className="flex items-center justify-center gap-3 py-12 text-cocoa-soft">
        {error ? <ErrorNote>{error}</ErrorNote> : (<><Spinner /> Finding your room…</>)}
      </Card>
    );
  }

  const { room, participants } = state;
  const drawn = room.drawVersion > 0;
  const meRecord = keyInactive ? undefined : myRecord;
  const keyRequests = state.keyRequests ?? [];
  const removed = !!me && !myRecord;
  const giftee = assignment.status === "ready" ? participants.find((p) => p.id === assignment.gift.id) : undefined;

  const forgetMe = () => setMe(null);

  async function onJoined(newMe: Identity) {
    await refresh();
    setMe(newMe);
  }

  return (
    <div className="space-y-5">
      <RoomHeader state={state} />

      {error && <ErrorNote>{error} (retrying…)</ErrorNote>}
      {restored.restoredIdentity && meRecord && (
        <p role="status" className="rounded-2xl bg-pine-soft px-4 py-3 text-pine-dark">
          Welcome back, {meRecord.name}! Your key was restored on this device. 🔑
        </p>
      )}

      {fresh && admin && (
        <Card tone="gold" className="ring-2 ring-gold">
          <h2 className="text-xl font-semibold">🔑 You&apos;re the organiser!</h2>
          <p className="mt-1 text-sm">
            This device now holds your organiser key. It&apos;s shown <strong>only once</strong>: copy the organiser link
            somewhere safe if you might switch devices. Don&apos;t share it.
          </p>
          <div className="mt-3 flex flex-col gap-2">
            <CopyButton variant="gold" getText={() => adminLink(code, admin)} label="Copy organiser link" />
            <Button
              variant="ghost"
              size="md"
              onClick={() => {
                try {
                  sessionStorage.removeItem(freshKey(code));
                } catch {}
                setFresh(false);
              }}
            >
              Got it, hide this
            </Button>
          </div>
        </Card>
      )}

      {removed && (
        <Card tone="berry">
          <p className="font-medium">You&apos;re no longer in this room.</p>
          <p className="mt-1 text-sm">The organiser may have removed you, or the room was reset.</p>
          {!room.locked && (
            <Button
              className="mt-3 w-full"
              size="md"
              onClick={() => {
                clearIdentity(code);
                setMe(null);
              }}
            >
              Join again
            </Button>
          )}
        </Card>
      )}

      {keyInactive && (
        <PendingKey me={me!} request={keyRequests.find((r) => r.participantId === me!.pid)} onCancel={forgetMe} />
      )}

      {!me && !room.locked && (
        <>
          <JoinForm code={code} onJoined={onJoined} />
          <RecoverKey code={code} participants={participants} onRequested={onJoined} />
        </>
      )}
      {!me && room.locked && (
        <>
          <Card tone="berry">
            <p className="font-medium">Names have already been drawn 🎲</p>
            <p className="mt-1 text-sm">
              If you joined on another device, open that device (same browser) or your personal link. Lost it? Ask
              for a new key below.
            </p>
          </Card>
          <RecoverKey code={code} participants={participants} onRequested={onJoined} defaultOpen />
        </>
      )}

      {admin && (
        <KeyRequests
          code={code}
          admin={admin}
          requests={keyRequests}
          participants={participants}
          drawn={drawn}
          onChanged={refresh}
        />
      )}

      {drawn && room.needsRedraw && (
        <Card tone="pine" className="ring-2 ring-pine/20">
          <h2 className="text-lg font-semibold">🔁 A redraw is needed</h2>
          <p className="mt-1 text-sm">
            {admin
              ? "Someone got a new key, so their envelope can't be opened. Redraw to seal fresh envelopes for everyone. Everyone gets a new giftee and old notes are cleared."
              : "Someone got a new key, so the organiser is about to redraw names. Your giftee may change, so check back in a minute."}
          </p>
          {admin && (
            <div className="mt-3">
              <DrawButton state={state} admin={admin} onChanged={refresh} redeal />
            </div>
          )}
        </Card>
      )}

      {meRecord && !drawn && <WaitingBanner count={participants.length} isAdmin={!!admin} />}

      {admin && !drawn && <DrawButton state={state} admin={admin} onChanged={refresh} />}


      {meRecord && drawn && !room.needsRedraw && (
        <>
          <GiftReveal assignment={assignment} participants={participants} budget={room.budget} />
          <SendNote code={code} giftee={giftee} />
          <Inbox me={me!} drawVersion={drawVersion} />
          <SantaReveal room={room} assignment={assignment} />
        </>
      )}

      {meRecord && (
        <WishlistEditor
          key={me!.pid}
          current={meRecord.wishlist}
          save={(text) => api.updateWishlist(me!, text)}
          onSaved={refresh}
        />
      )}

      <Participants
        code={code}
        participants={participants}
        meId={me?.pid ?? null}
        fingerprints={fingerprints}
        admin={admin}
        locked={room.locked}
        onChanged={refresh}
      />

      {meRecord && <YourKey me={me!} fingerprint={fingerprints[me!.pid]} />}

      <PrivacyNote />
    </div>
  );
}

function RoomHeader({ state }: { state: RoomState }) {
  const { room, participants } = state;
  const date = room.exchangeDate
    ? new Date(`${room.exchangeDate}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", month: "long", day: "numeric" })
    : null;
  return (
    <header className="text-center">
      <Link href="/" className="font-hand text-xl text-pine">
        ← Secret Santa Rooms
      </Link>
      <h1 className="mt-1 text-3xl font-semibold break-words">{room.name}</h1>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-sm">
        {room.budget && <span className="rounded-full bg-gold-soft px-3 py-1">💰 {room.budget}</span>}
        {date && <span className="rounded-full bg-pine-soft px-3 py-1">📅 {date}</span>}
        <span className="rounded-full bg-berry-soft px-3 py-1">
          🧝 {participants.length} {plural(participants.length, "elf", "elves")}
        </span>
      </div>
      <div className="mt-4 flex items-center justify-center gap-2">
        <span className="rounded-2xl bg-paper px-4 py-2 font-mono text-2xl font-semibold tracking-[0.25em] shadow-inner ring-1 ring-cocoa/10">
          {room.code}
        </span>
        {!room.locked && <CopyButton size="md" getText={() => inviteLink(room.code)} label="Copy invite" copiedLabel="Copied! 🎄" />}
      </div>
    </header>
  );
}

function WaitingBanner({ count, isAdmin }: { count: number; isAdmin: boolean }) {
  const missing = MIN_PARTICIPANTS - count;
  return (
    <div className="rounded-3xl bg-pine px-5 py-4 text-center text-white shadow-lg">
      <p className="text-3xl motion-safe:animate-wiggle" aria-hidden>
        {missing > 0 ? "⏳" : "🎩"}
      </p>
      <p className="mt-1 text-lg font-medium" role="status" aria-live="polite">
        {missing > 0
          ? `Ho ho hold on, waiting for ${missing} more ${plural(missing, "elf", "elves")}…`
          : isAdmin
            ? "Everyone here? Draw names when you're ready!"
            : "Everyone's here! Waiting for the organiser to draw names…"}
      </p>
      <p className="font-hand text-lg text-gold-soft">Add a wishlist while you wait ✨</p>
    </div>
  );
}

function YourKey({ me, fingerprint }: { me: Identity; fingerprint: string | undefined }) {
  return (
    <Card>
      <h2 className="text-lg font-semibold">🔑 Your secret key</h2>
      <p className="mt-1 text-sm text-cocoa-soft">
        Fingerprint: <span className="text-base tracking-widest">{fingerprint ?? "…"}</span>
      </p>
      <p className="mt-2 text-sm">
        Want to check your giftee on another device? Copy your personal link and open it there. The link <em>is</em> your
        key: don&apos;t paste it in the group chat!
      </p>
      <CopyButton className="mt-3 w-full" getText={() => personalLink(me)} label="Copy my personal link" />
    </Card>
  );
}

function PrivacyNote() {
  return (
    <details className="rounded-3xl bg-paper/70 px-5 py-4 text-sm text-cocoa-soft">
      <summary className="cursor-pointer font-medium text-cocoa">🔒 How is this private?</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Your phone makes a key pair; only the public half goes to the server.</li>
        <li>The organiser&apos;s browser draws names and seals each one so only its giver can open it.</li>
        <li>The server only ever stores sealed envelopes. Whoever runs it can&apos;t peek.</li>
        <li>
          <Hand className="text-base">Fine print:</Hand> the server could in theory ship modified code, so ideally the
          person who taps &quot;Draw&quot; isn&apos;t the person hosting the app.
        </li>
      </ul>
    </details>
  );
}
