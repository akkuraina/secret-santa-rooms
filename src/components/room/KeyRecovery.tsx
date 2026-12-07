"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { exportPrivateKey, exportPublicKey, generateKeyPair, keyFingerprint } from "@/lib/crypto";
import { clearIdentity, saveIdentity, type Identity } from "@/lib/identity";
import type { KeyRequest, PublicParticipant } from "@/lib/types";
import { Button, Card, ErrorNote, Hand } from "../ui";

function useFingerprint(publicKey: string | undefined) {
  const [fp, setFp] = useState<string | null>(null);
  useEffect(() => {
    if (!publicKey) return;
    let cancelled = false;
    keyFingerprint(publicKey).then((f) => !cancelled && setFp(f)).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [publicKey]);
  return fp;
}

/** For someone on a device without their key: pick your name and ask the organiser for a new key. */
export function RecoverKey({
  code,
  participants,
  onRequested,
  defaultOpen = false,
}: {
  code: string;
  participants: PublicParticipant[];
  onRequested: (me: Identity) => Promise<void> | void;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [pid, setPid] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (participants.length === 0) return null;

  if (!open) {
    return (
      <p className="text-center text-sm">
        <button type="button" className="font-semibold text-berry underline" onClick={() => setOpen(true)}>
          Already joined but lost your key? 🔑
        </button>
      </p>
    );
  }

  async function request() {
    const person = participants.find((p) => p.id === pid);
    if (!person) return setError("Pick your name first.");
    setBusy(true);
    setError(null);
    try {
      // A brand-new key pair, made right here. Only the public half is uploaded.
      const kp = await generateKeyPair();
      const [pk, sk] = await Promise.all([exportPublicKey(kp.publicKey), exportPrivateKey(kp.privateKey)]);
      const res = await api.requestNewKey(code, person.id, pk);
      const me: Identity = { v: 1, code, pid: person.id, token: res.participantToken, name: person.name, sk, pk };
      saveIdentity(me);
      await onRequested(me);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't send the request.");
      setBusy(false);
    }
  }

  return (
    <Card tone="gold">
      <h2 className="text-lg font-semibold">🔑 Lost your key?</h2>
      <p className="mt-1 text-sm">
        Opened the room on a new phone or browser? Pick your name to get a fresh key on this device. The organiser
        approves it, then redraws names so your envelope can be opened here.
      </p>
      <div className="mt-3 flex gap-2">
        <select
          aria-label="Your name"
          value={pid}
          onChange={(e) => setPid(e.target.value)}
          className="min-h-12 min-w-0 flex-1 rounded-2xl border-2 border-cocoa/10 bg-white px-3"
        >
          <option value="">I am…</option>
          {participants.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <Button size="md" variant="secondary" disabled={!pid} busy={busy} onClick={request}>
          Get a new key
        </Button>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </Card>
  );
}

/** Shown on a device whose key isn't the active one for this person (waiting for approval, or replaced). */
export function PendingKey({
  me,
  request,
  onCancel,
}: {
  me: Identity;
  request: KeyRequest | undefined;
  onCancel: () => void;
}) {
  const fp = useFingerprint(me.pk);
  const waiting = request?.publicKey === me.pk;
  return (
    <Card tone="gold" className="ring-2 ring-gold">
      {waiting ? (
        <>
          <h2 className="text-xl font-semibold">⏳ Waiting for the organiser</h2>
          <p className="mt-1">
            Your new key for <strong>{me.name}</strong> needs the organiser&apos;s OK. Tell them these emoji so they know
            it&apos;s really you:
          </p>
          <p className="mt-3 rounded-2xl bg-paper py-3 text-center text-3xl tracking-[0.3em]">{fp ?? "…"}</p>
          <p className="mt-2 text-center">
            <Hand className="text-lg">This page updates by itself once they approve.</Hand>
          </p>
        </>
      ) : (
        <>
          <h2 className="text-xl font-semibold">🔑 This device&apos;s key isn&apos;t active</h2>
          <p className="mt-1 text-sm">
            The key saved here for <strong>{me.name}</strong> was replaced, or your request was declined. If you still
            need access on this device, ask for a new key again.
          </p>
        </>
      )}
      <Button
        className="mt-3 w-full"
        variant="ghost"
        size="md"
        onClick={() => {
          clearIdentity(me.code);
          onCancel();
        }}
      >
        {waiting ? "Cancel / I picked the wrong name" : "Start over on this device"}
      </Button>
    </Card>
  );
}

/** Organiser: approve or decline lost-key requests after checking fingerprints. */
export function KeyRequests({
  code,
  admin,
  requests,
  participants,
  drawn,
  onChanged,
}: {
  code: string;
  admin: string;
  requests: KeyRequest[];
  participants: PublicParticipant[];
  drawn: boolean;
  onChanged: () => Promise<void> | void;
}) {
  if (requests.length === 0) return null;
  return (
    <Card tone="gold" className="ring-2 ring-gold">
      <h2 className="text-xl font-semibold">🔑 New key requests</h2>
      <p className="mt-1 text-sm">
        Ask each person to read out the emoji on their screen. Approve only if they match.
        {drawn && " After approving, you'll need to redraw names."}
      </p>
      <ul className="mt-3 space-y-2">
        {requests.map((r) => (
          <KeyRequestRow
            key={r.participantId + r.publicKey.slice(-8)}
            code={code}
            admin={admin}
            request={r}
            name={participants.find((p) => p.id === r.participantId)?.name ?? "Someone"}
            onChanged={onChanged}
          />
        ))}
      </ul>
    </Card>
  );
}

function KeyRequestRow({
  code,
  admin,
  request,
  name,
  onChanged,
}: {
  code: string;
  admin: string;
  request: KeyRequest;
  name: string;
  onChanged: () => Promise<void> | void;
}) {
  const fp = useFingerprint(request.publicKey);
  const [busy, setBusy] = useState<null | "ok" | "no">(null);
  const [error, setError] = useState<string | null>(null);

  async function act(kind: "ok" | "no") {
    setBusy(kind);
    setError(null);
    try {
      if (kind === "ok") await api.approveNewKey(code, request.participantId, request.publicKey, admin);
      else await api.declineNewKey(code, request.participantId, admin);
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <li className="rounded-2xl bg-paper px-4 py-3">
      <p className="font-medium">{name}</p>
      <p className="text-2xl tracking-[0.25em]">{fp ?? "…"}</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button size="sm" variant="secondary" busy={busy === "ok"} disabled={busy !== null || !fp} onClick={() => act("ok")}>
          Emoji match ✓
        </Button>
        <Button size="sm" variant="danger" busy={busy === "no"} disabled={busy !== null} onClick={() => act("no")}>
          Decline
        </Button>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </li>
  );
}
