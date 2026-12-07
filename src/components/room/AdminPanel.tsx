"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { performDraw } from "@/lib/draw";
import { adminLink } from "@/lib/identity";
import { MIN_PARTICIPANTS, type ExclusionPair, type RoomState } from "@/lib/types";
import { celebrate } from "../confetti";
import { Button, Card, CopyButton, ErrorNote, Hand } from "../ui";

export function AdminPanel({
  state,
  admin,
  onChanged,
}: {
  state: RoomState;
  admin: string;
  onChanged: () => Promise<void> | void;
}) {
  const { room, participants } = state;
  const drawn = room.drawVersion > 0;
  const [busy, setBusy] = useState<null | "draw" | "redeal" | "reopen" | "santa" | "excl">(null);
  const [confirm, setConfirm] = useState<null | "draw" | "redeal" | "reopen">(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [a, setA] = useState("");
  const [b, setB] = useState("");

  const nameOf = (id: string) => participants.find((p) => p.id === id)?.name ?? "someone";
  const enough = participants.length >= MIN_PARTICIPANTS;

  async function run<T>(kind: NonNullable<typeof busy>, fn: () => Promise<T>) {
    setBusy(kind);
    setError(null);
    setSuccess(null);
    try {
      await fn();
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  }

  function draw(redeal: boolean) {
    const kind = redeal ? "redeal" : "draw";
    if (confirm !== kind) return setConfirm(kind);
    return run(kind, async () => {
      // Everything sensitive happens inside performDraw, in this browser.
      // Only ciphertexts come back out of it.
      const encrypted = await performDraw(participants, room.exclusions);
      await api.draw(room.code, { ...encrypted, redeal }, admin);
      setSuccess(redeal ? "Re-dealt! Everyone has a fresh giftee 🎁" : "Names drawn! Everyone can open their gift now 🎁");
      void celebrate();
    });
  }

  function saveExclusions(pairs: ExclusionPair[]) {
    return run("excl", () => api.setExclusions(room.code, pairs, admin));
  }

  return (
    <Card tone="pine" className="ring-2 ring-pine/20">
      <h2 className="text-xl font-semibold">
        <span aria-hidden>🎩</span> Organiser tools
      </h2>
      <p className="mt-1 text-sm text-cocoa-soft">
        The draw happens on <em>this</em> device, and only scrambled envelopes are sent to the server. Nobody sees the
        result, not even you.
      </p>

      {!drawn && (
        <>
          <div className="mt-5">
            <h3 className="font-semibold">Keep apart (optional)</h3>
            <p className="text-sm text-cocoa-soft">E.g. couples who&apos;d rather not draw each other.</p>
            {room.exclusions.length > 0 && (
              <ul className="mt-2 space-y-2">
                {room.exclusions.map(([x, y]) => (
                  <li key={`${x}-${y}`} className="flex items-center justify-between rounded-2xl bg-paper px-4 py-2">
                    <span>
                      {nameOf(x)} <span aria-label="and">💞</span> {nameOf(y)}
                    </span>
                    <Button
                      size="sm"
                      variant="danger"
                      aria-label={`Remove pair ${nameOf(x)} and ${nameOf(y)}`}
                      disabled={busy !== null}
                      onClick={() => saveExclusions(room.exclusions.filter((p) => !(p[0] === x && p[1] === y)))}
                    >
                      ✕
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {participants.length >= 2 && (
              <div className="mt-3 grid grid-cols-[1fr_1fr_auto] gap-2">
                {[
                  [a, setA, "First person"],
                  [b, setB, "Second person"],
                ].map(([val, set, label]) => (
                  <select
                    key={label as string}
                    aria-label={label as string}
                    value={val as string}
                    onChange={(e) => (set as (v: string) => void)(e.target.value)}
                    className="min-h-12 min-w-0 rounded-2xl border-2 border-cocoa/10 bg-white px-2"
                  >
                    <option value="">Pick…</option>
                    {participants.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                ))}
                <Button
                  size="md"
                  variant="secondary"
                  disabled={!a || !b || a === b || busy !== null}
                  busy={busy === "excl"}
                  onClick={() => {
                    void saveExclusions([...room.exclusions, [a, b]]);
                    setA("");
                    setB("");
                  }}
                >
                  Add
                </Button>
              </div>
            )}
          </div>

          <div className="mt-6">
            <Button
              className="w-full"
              variant={confirm === "draw" ? "gold" : "primary"}
              disabled={!enough || (busy !== null && busy !== "draw")}
              busy={busy === "draw"}
              onClick={() => draw(false)}
            >
              {busy === "draw"
                ? "Shaking the hat…"
                : confirm === "draw"
                  ? "Tap again: this locks the room"
                  : "Draw names 🎲"}
            </Button>
            {!enough && (
              <p className="mt-2 text-center text-sm text-cocoa-soft">
                <Hand className="text-lg">You need at least 3 elves to draw.</Hand>
              </p>
            )}
          </div>
        </>
      )}

      {drawn && (
        <div className="mt-4 space-y-3">
          <p className="rounded-2xl bg-paper px-4 py-3">
            ✅ Names drawn{room.drawVersion > 1 ? ` (deal #${room.drawVersion})` : ""}. The room is locked.
          </p>
          {!room.santaRevealOpen && (
            <Button className="w-full" variant="gold" size="md" busy={busy === "santa"} disabled={busy !== null}
              onClick={() => run("santa", () => api.roomAction(room.code, "openSantaReveal", admin))}>
              Unwrap all Santas now 🎅
            </Button>
          )}
          <Button className="w-full" variant="ghost" size="md" busy={busy === "redeal"} disabled={busy !== null && busy !== "redeal"}
            onClick={() => draw(true)}>
            {confirm === "redeal" ? "Tap again: everyone gets a new giftee" : "Re-deal names 🔁"}
          </Button>
          <Button className="w-full" variant="danger" size="md" busy={busy === "reopen"} disabled={busy !== null && busy !== "reopen"}
            onClick={() => {
              if (confirm !== "reopen") return setConfirm("reopen");
              return run("reopen", () => api.roomAction(room.code, "reopen", admin));
            }}>
            {confirm === "reopen" ? "Tap again: cancel the draw & reopen" : "Reopen room for latecomers"}
          </Button>
        </div>
      )}

      {success && (
        <p role="status" className="mt-4 rounded-2xl bg-paper px-4 py-3 text-center font-medium text-pine motion-safe:animate-pop-in">
          {success}
        </p>
      )}
      <ErrorNote>{error}</ErrorNote>

      <div className="mt-5 border-t border-pine/15 pt-4">
        <CopyButton
          className="w-full"
          size="sm"
          getText={() => adminLink(room.code, admin)}
          label="🔑 Copy organiser link (keep it to yourself)"
        />
      </div>
    </Card>
  );
}
