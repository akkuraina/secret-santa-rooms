"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { hybridDecrypt, hybridEncrypt, importPrivateKey, importPublicKey } from "@/lib/crypto";
import type { Identity } from "@/lib/identity";
import { MESSAGE_MAX_CHARS } from "@/lib/schemas";
import type { PublicParticipant } from "@/lib/types";
import { Button, Card, ErrorNote, Label, Spinner, Textarea } from "../ui";

/** Send an anonymous note to your giftee. Encrypted to their key, stored under their id only. */
export function SendNote({ code, giftee }: { code: string; giftee: PublicParticipant | undefined }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!giftee) return null;

  async function send() {
    if (!giftee || !text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const c = await hybridEncrypt(await importPublicKey(giftee.publicKey), text.trim());
      await api.sendMessage(code, giftee.id, c);
      setText("");
      setSent(true);
      setTimeout(() => setSent(false), 3000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't send your note.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Label htmlFor="note">🤫 Send your giftee an anonymous note</Label>
      <p className="mb-2 text-sm text-cocoa-soft">
        Ask their size, favourite colour… Your name isn&apos;t attached, and the note is encrypted so only they can read it.
      </p>
      <Textarea
        id="note"
        rows={3}
        maxLength={MESSAGE_MAX_CHARS}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Psst… tea or coffee person?"
      />
      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="text-sm text-cocoa-soft">
          {text.length}/{MESSAGE_MAX_CHARS}
        </span>
        <Button variant="secondary" size="md" onClick={send} busy={busy} disabled={!text.trim()}>
          {sent ? "Sent! ✉️" : "Send anonymously"}
        </Button>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </Card>
  );
}

type Note = { text: string | null; at: number };

/** Notes addressed to you, decrypted in this browser. */
export function Inbox({ me, drawVersion }: { me: Identity; drawVersion: number }) {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { messages } = await api.getMessages(me);
      const key = await importPrivateKey(me.sk);
      const out = await Promise.all(
        messages.map(async (m) => ({ text: await hybridDecrypt(key, m.c).catch(() => null), at: m.at })),
      );
      setNotes(out);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load notes.");
    } finally {
      setLoading(false);
    }
  }, [me]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(() => !document.hidden && load(), 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load, drawVersion]);

  return (
    <Card tone="berry">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">💌 Notes from your Santa</h2>
        <Button variant="ghost" size="sm" onClick={load} busy={loading} aria-label="Refresh notes">
          {loading ? "" : "↻"}
        </Button>
      </div>
      {notes === null ? (
        <p className="mt-3 flex items-center gap-2 text-cocoa-soft">
          <Spinner /> Checking the mailbox…
        </p>
      ) : notes.length === 0 ? (
        <p className="mt-3 text-cocoa-soft">No notes yet. Your Santa might be shy!</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {notes.map((n, i) => (
            <li key={i} className="rounded-2xl bg-paper px-4 py-3">
              {n.text === null ? (
                <span className="text-cocoa-soft">🔒 This note couldn&apos;t be opened on this device.</span>
              ) : (
                <p className="whitespace-pre-wrap break-words font-hand text-2xl leading-snug">{n.text}</p>
              )}
              <p className="mt-1 text-xs text-cocoa-soft">
                {new Date(n.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
              </p>
            </li>
          ))}
        </ul>
      )}
      <ErrorNote>{error}</ErrorNote>
    </Card>
  );
}
