"use client";

import { useState } from "react";
import { Button, Card, ErrorNote, Label, Textarea } from "../ui";

export function WishlistEditor({
  current,
  save: persist,
  onSaved,
  title = "🎁 Your wishlist & hints",
  id = "wishlist",
  bare = false,
}: {
  current: string;
  save: (text: string) => Promise<unknown>;
  onSaved: () => void;
  title?: string;
  id?: string;
  /** Render without the card wrapper (for inline use in the participant list). */
  bare?: boolean;
}) {
  const [text, setText] = useState(current);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const dirty = text.trim() !== current;

  async function save() {
    setStatus("saving");
    setError(null);
    try {
      await persist(text);
      setStatus("saved");
      onSaved();
      setTimeout(() => setStatus("idle"), 2000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
      setStatus("idle");
    }
  }

  return (
    <Wrapper bare={bare}>
      <Label htmlFor={id} hint="(optional, everyone in the room can see it)">
        {title}
      </Label>
      <Textarea
        id={id}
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
    </Wrapper>
  );
}

function Wrapper({ bare, children }: { bare: boolean; children: React.ReactNode }) {
  return bare ? <div className="mt-2">{children}</div> : <Card tone="gold">{children}</Card>;
}
