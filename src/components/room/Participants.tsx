"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import type { PublicParticipant } from "@/lib/types";
import { Button, Card, ErrorNote, Hand, plural } from "../ui";
import { WishlistEditor } from "./WishlistEditor";

const AVATAR_BG = ["bg-berry", "bg-pine", "bg-gold", "bg-[#5a7fa8]", "bg-[#a0527e]"];

export function Avatar({ name, index }: { name: string; index: number }) {
  return (
    <span
      aria-hidden
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg font-semibold text-white ${AVATAR_BG[index % AVATAR_BG.length]}`}
    >
      {Array.from(name)[0]?.toUpperCase()}
    </span>
  );
}

export function Participants({
  code,
  participants,
  meId,
  fingerprints,
  admin,
  locked,
  onChanged,
}: {
  code: string;
  participants: PublicParticipant[];
  meId: string | null;
  fingerprints: Record<string, string>;
  admin: string | null;
  locked: boolean;
  onChanged: () => void;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  async function remove(id: string) {
    if (!admin) return;
    if (confirming !== id) return setConfirming(id);
    setConfirming(null);
    try {
      await api.removeParticipant(code, id, admin);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't remove them.");
    }
  }

  return (
    <Card>
      <div className="flex items-baseline justify-between">
        <h2 className="text-xl font-semibold">Elves in the room</h2>
        <span className="text-cocoa-soft">
          {participants.length} / 20
        </span>
      </div>

      {participants.length === 0 ? (
        <p className="mt-4 rounded-2xl bg-cream px-4 py-6 text-center text-cocoa-soft">
          <span className="block text-3xl" aria-hidden>
            🛷
          </span>
          <Hand className="text-xl">Nobody here yet. Share the room code!</Hand>
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-cocoa/5">
          {participants.map((p, i) => (
            <li key={p.id} className="flex items-start gap-3 py-3 motion-safe:animate-pop-in">
              <Avatar name={p.name} index={i} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {p.name}
                  {p.id === meId && <span className="ml-1.5 rounded-full bg-gold-soft px-2 py-0.5 text-xs">you</span>}
                </p>
                <p className="text-sm tracking-widest" title="Key fingerprint. Ask them to check it matches what they see!">
                  {fingerprints[p.id] ?? "…"}
                </p>
                {admin && editing === p.id ? (
                  <WishlistEditor
                    bare
                    id={`wishlist-${p.id}`}
                    title={`🎁 ${p.name}'s wishlist`}
                    current={p.wishlist}
                    save={(text) => api.adminUpdateWishlist(code, p.id, text, admin)}
                    onSaved={() => {
                      setEditing(null);
                      onChanged();
                    }}
                  />
                ) : p.wishlist && (
                  <details className="mt-1 text-sm text-cocoa-soft">
                    <summary className="cursor-pointer select-none">🎁 Wishlist</summary>
                    <p className="mt-1 whitespace-pre-wrap break-words">{p.wishlist}</p>
                  </details>
                )}
              </div>
              {admin && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setEditing(editing === p.id ? null : p.id)}
                  aria-label={editing === p.id ? "Close wishlist editor" : `Edit ${p.name}'s wishlist`}
                >
                  {editing === p.id ? "Done" : "✏️"}
                </Button>
              )}
              {admin && !locked && (
                <Button
                  variant={confirming === p.id ? "primary" : "danger"}
                  size="sm"
                  onClick={() => remove(p.id)}
                  onBlur={() => setConfirming(null)}
                  aria-label={`Remove ${p.name}`}
                >
                  {confirming === p.id ? "Remove?" : "✕"}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <ErrorNote>{error}</ErrorNote>
      {participants.length > 0 && (
        <p className="mt-3 text-xs text-cocoa-soft">
          The emoji next to each name is their key&apos;s fingerprint. On the call, check that yours matches what{" "}
          {plural(participants.length, "others see", "everyone else sees")}.
        </p>
      )}
    </Card>
  );
}
