"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { performDraw } from "@/lib/draw";
import { MIN_PARTICIPANTS, type RoomState } from "@/lib/types";
import { celebrate } from "../confetti";
import { Button, ErrorNote, Hand } from "../ui";

/**
 * The organiser's control: draw names (in this browser) and lock the room.
 * With `redeal`, draws again after someone got a new key, so every envelope matches a live key.
 */
export function DrawButton({
  state,
  admin,
  onChanged,
  redeal = false,
}: {
  state: RoomState;
  admin: string;
  onChanged: () => Promise<void> | void;
  redeal?: boolean;
}) {
  const { room, participants } = state;
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enough = participants.length >= MIN_PARTICIPANTS;

  async function draw() {
    if (!confirm) return setConfirm(true);
    setBusy(true);
    setError(null);
    try {
      // Everything sensitive happens inside performDraw, in this browser.
      // Only ciphertexts come back out of it.
      const encrypted = await performDraw(participants, []);
      await api.draw(room.code, { ...encrypted, redeal }, admin);
      void celebrate();
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  }

  return (
    <div>
      <Button
        className="w-full"
        variant={confirm ? "gold" : "primary"}
        disabled={!enough || busy}
        busy={busy}
        onClick={draw}
        onBlur={() => setConfirm(false)}
      >
        {busy
          ? "Shaking the hat…"
          : confirm
            ? redeal
              ? "Tap again: everyone gets a new giftee"
              : "Tap again: this locks the room"
            : redeal
              ? "Redraw names 🔁"
              : "Draw names 🎲"}
      </Button>
      {!enough && (
        <p className="mt-2 text-center text-sm text-cocoa-soft">
          <Hand className="text-lg">You need at least 3 elves to draw.</Hand>
        </p>
      )}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
