"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { exportPrivateKey, exportPublicKey, generateKeyPair } from "@/lib/crypto";
import { saveIdentity, type Identity } from "@/lib/identity";
import { personNameSchema } from "@/lib/schemas";
import { Button, Card, ErrorNote, Hand, Input, Label } from "../ui";

export function JoinForm({ code, onJoined }: { code: string; onJoined: (me: Identity) => Promise<void> }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = personNameSchema.safeParse(name);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    try {
      // The key pair is made right here. Only the public half is uploaded.
      const kp = await generateKeyPair();
      const [pk, sk] = await Promise.all([exportPublicKey(kp.publicKey), exportPrivateKey(kp.privateKey)]);
      const res = await api.join(code, { name: parsed.data, publicKey: pk });
      const me: Identity = { v: 1, code, pid: res.participantId, token: res.participantToken, name: parsed.data, sk, pk };
      saveIdentity(me);
      await onJoined(me);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't join. Please try again.");
      setBusy(false);
    }
  }

  return (
    <Card>
      <h2 className="text-2xl font-semibold">
        Join the fun <span aria-hidden>🧝</span>
      </h2>
      <p className="mt-1 text-cocoa-soft">
        <Hand className="text-xl">What should the other elves call you?</Hand>
      </p>
      <form onSubmit={submit} className="mt-4 space-y-4">
        <div>
          <Label htmlFor="join-name">Your name</Label>
          <Input
            id="join-name"
            autoComplete="given-name"
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Priya"
            enterKeyHint="go"
          />
        </div>
        <Button type="submit" className="w-full" busy={busy}>
          {busy ? "Wrapping your secret key…" : "Join the room 🎄"}
        </Button>
      </form>
      <ErrorNote>{error}</ErrorNote>
      <p className="mt-4 text-sm text-cocoa-soft">
        🔐 Your phone makes a secret key that never leaves this device. That&apos;s what keeps your giftee a secret, even from us.
      </p>
    </Card>
  );
}
