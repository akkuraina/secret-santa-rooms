"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/api";
import { decryptGift, decryptSanta, importPrivateKey, keyFingerprint, type GiftPayload } from "@/lib/crypto";
import type { Identity } from "@/lib/identity";
import type { PublicParticipant, RoomState } from "@/lib/types";

const LOBBY_POLL_MS = 2000;
const AFTER_DRAW_POLL_MS = 10_000;

/** Polls the public room state: every 2s in the lobby, slower once names are drawn. */
export function useRoom(code: string) {
  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const interval = useRef(LOBBY_POLL_MS);

  const refresh = useCallback(async () => {
    try {
      const s = await api.getRoom(code);
      setState(s);
      setError(null);
      setNotFound(false);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setNotFound(true);
      else setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  }, [code]);

  useEffect(() => {
    interval.current = state && state.room.drawVersion > 0 ? AFTER_DRAW_POLL_MS : LOBBY_POLL_MS;
  }, [state]);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const loop = async () => {
      if (!document.hidden) await refresh();
      if (!stopped) timer = setTimeout(loop, interval.current);
    };
    timer = setTimeout(loop, 0);
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  return { state, error, notFound, refresh, setState };
}

export type AssignmentState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; gift: GiftPayload; santaName: string | null; drawVersion: number }
  | { status: "missing" }
  | { status: "error"; message: string };

/**
 * Fetches ONLY this participant's ciphertexts and decrypts them locally.
 * Re-runs when the draw version changes (re-deal) or the santa reveal opens.
 */
export function useAssignment(me: Identity | null, drawVersion: number, santaRevealOpen: boolean) {
  const [result, setResult] = useState<AssignmentState>({ status: "idle" });

  useEffect(() => {
    if (!me || drawVersion === 0) return;
    let cancelled = false;
    (async () => {
      setResult({ status: "loading" });
      try {
        const res = await api.getAssignment(me);
        if (!res.gift) {
          if (!cancelled) setResult({ status: "missing" });
          return;
        }
        const key = await importPrivateKey(me.sk);
        let gift: GiftPayload;
        try {
          gift = await decryptGift(key, res.gift);
        } catch {
          if (!cancelled)
            setResult({
              status: "error",
              message: "This device's key can't open your gift. Open your personal link from the device you joined on.",
            });
          return;
        }
        const santaName = res.santa ? await decryptSanta(key, res.santa).catch(() => null) : null;
        if (!cancelled) setResult({ status: "ready", gift, santaName, drawVersion: res.drawVersion });
      } catch (e) {
        if (!cancelled) setResult({ status: "error", message: e instanceof Error ? e.message : "Couldn't load your gift." });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [me, drawVersion, santaRevealOpen]);

  return drawVersion === 0 ? ({ status: "idle" } as AssignmentState) : result;
}

/** Emoji fingerprints for everyone's public key, so people can compare them on the call. */
export function useFingerprints(participants: PublicParticipant[] | undefined) {
  const [prints, setPrints] = useState<Record<string, string>>({});
  const keySig = participants?.map((p) => p.id + p.publicKey.slice(-8)).join(",") ?? "";

  useEffect(() => {
    if (!participants?.length) return;
    let cancelled = false;
    Promise.all(participants.map(async (p) => [p.id, await keyFingerprint(p.publicKey)] as const))
      .then((pairs) => {
        if (!cancelled) setPrints(Object.fromEntries(pairs));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keySig captures the relevant changes
  }, [keySig]);

  return prints;
}
