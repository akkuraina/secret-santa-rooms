"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import type { Identity } from "@/lib/identity";
import { Button, Card, ErrorNote, Label, Textarea } from "../ui";

export function WishlistEditor({ me, current, onSaved }: { me: Identity; current: string; onSaved: () => void }) {
  const [text, setText] = useState(current);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const dirty = text.trim() !== current;

  async function save() {
    setStatus("saving");
    setError(null);
    try {
      await api.updateWishlist(me, text);
      setStatus("saved");
      onSaved();
      setTimeout(() => setStatus("idle"), 2000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
      setStatus("idle");
    }
  }

  return (
    <Card tone="gold">
      <Label htmlFor="wishlist" hint="(optional, everyone in the room can see it)">
        🎁 Wishlist &amp; hints
      </Label>
      <Textarea
        id="wishlist"
        rows={3}
        maxLength={500}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Cosy socks, dark chocolate, anything with cats…"
      />
      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="text-sm text-cocoa-soft">{text.length}/500</span>
        <Button variant="secondary" size="md" onClick={save} busy={status === "saving"} disabled={!dirty && status !== "saved"}>
          {status === "saved" ? "Saved ✓" : "Save wishlist"}
        </Button>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </Card>
  );
}
