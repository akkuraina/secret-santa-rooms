"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import type { PublicParticipant } from "@/lib/types";
import type { AssignmentState } from "./hooks";
import { Button, Card, Hand, Spinner } from "../ui";

const HOLD_MS = 700;
const SHOW_MS = 10_000;

type Phase = "closed" | "holding" | "open";

export function GiftReveal({
  assignment,
  participants,
  budget,
}: {
  assignment: AssignmentState;
  participants: PublicParticipant[];
  budget: string | null;
}) {
  const [phase, setPhaseState] = useState<Phase>("closed");
  // Mirrors `phase` synchronously so pointer handlers never start duplicate timers.
  const phaseRef = useRef<Phase>("closed");
  const holdTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  const hide = useCallback(() => {
    clearTimeout(holdTimer.current);
    clearTimeout(hideTimer.current);
    setPhase("closed");
  }, [setPhase]);

  const start = useCallback(() => {
    if (phaseRef.current !== "closed") return;
    setPhase("holding");
    holdTimer.current = setTimeout(() => {
      setPhase("open");
      hideTimer.current = setTimeout(() => setPhase("closed"), SHOW_MS);
    }, HOLD_MS);
  }, [setPhase]);

  const cancelHold = useCallback(() => {
    if (phaseRef.current !== "holding") return;
    clearTimeout(holdTimer.current);
    setPhase("closed");
  }, [setPhase]);

  // Close the box if the tab is hidden (switching apps, starting a screen share…).
  useEffect(() => {
    const onVis = () => document.hidden && hide();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      clearTimeout(holdTimer.current);
      clearTimeout(hideTimer.current);
    };
  }, [hide]);

  if (assignment.status === "idle" || assignment.status === "loading") {
    return (
      <Card className="flex items-center justify-center gap-3 py-10 text-cocoa-soft">
        <Spinner /> Fetching your sealed envelope…
      </Card>
    );
  }
  if (assignment.status === "missing") {
    return (
      <Card tone="berry">
        <p className="font-medium">No gift found for you in this draw 🤔</p>
        <p className="mt-1 text-sm">Ask the organiser to re-deal names.</p>
      </Card>
    );
  }
  if (assignment.status === "error") {
    return (
      <Card tone="berry">
        <p className="font-medium">🔒 Couldn&apos;t open your envelope</p>
        <p className="mt-1 text-sm">{assignment.message}</p>
      </Card>
    );
  }

  const giftee = participants.find((p) => p.id === assignment.gift.id);
  const open = phase === "open";

  return (
    <Card className="overflow-hidden text-center">
      <h2 className="text-2xl font-semibold">Your Secret Santa giftee</h2>
      <p className="relative z-30 mx-auto mt-2 inline-block rounded-full bg-berry-soft px-3 py-1 text-sm font-medium text-berry-dark">
        🙈 Don&apos;t screen-share while viewing!
      </p>

      <div
        className={`relative mx-auto mt-8 flex h-72 w-full max-w-xs flex-col items-center justify-end ${open ? "gift-open" : ""} ${phase === "holding" ? "gift-holding" : ""}`}
        style={{ "--hold-ms": `${HOLD_MS}ms` } as CSSProperties}
      >
        {open && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-x-2 top-0 z-20 rounded-2xl bg-paper px-4 py-4 shadow-xl ring-2 ring-gold motion-safe:animate-pop-in"
          >
            <p className="text-sm text-cocoa-soft">You&apos;re buying a gift for…</p>
            <p className="font-hand text-5xl leading-tight text-berry break-words">{assignment.gift.name}</p>
            {budget && <p className="text-sm text-cocoa-soft">Budget: {budget}</p>}
          </div>
        )}

        {/* lid */}
        <div className="gift-lid relative z-10 h-10 w-52 rounded-lg bg-berry-dark shadow-md">
          <div className="absolute inset-y-0 left-1/2 w-6 -translate-x-1/2 bg-gold" />
          <div className="absolute -top-7 left-1/2 flex -translate-x-1/2" aria-hidden>
            <span className="block h-8 w-10 -rotate-[25deg] rounded-[50%] border-[6px] border-gold" />
            <span className="block h-8 w-10 rotate-[25deg] rounded-[50%] border-[6px] border-gold" />
          </div>
        </div>
        {/* body */}
        <div className="gift-body relative h-32 w-48 rounded-b-xl bg-berry shadow-lg">
          <div className="absolute inset-y-0 left-1/2 w-6 -translate-x-1/2 bg-gold" />
          <div className="absolute inset-x-0 top-1/2 h-1 bg-white/10" />
        </div>
      </div>

      {!open ? (
        <>
          <button
            type="button"
            className="mt-6 w-full select-none touch-none rounded-2xl bg-pine px-6 py-5 text-lg font-semibold text-white shadow-[0_4px_0_var(--color-pine-dark)] active:translate-y-[3px] active:shadow-none"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture?.(e.pointerId);
              start();
            }}
            onPointerUp={cancelHold}
            onPointerCancel={cancelHold}
            onLostPointerCapture={cancelHold}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => {
              if ((e.key === " " || e.key === "Enter") && !e.repeat) {
                e.preventDefault();
                start();
              }
            }}
            onKeyUp={(e) => (e.key === " " || e.key === "Enter") && cancelHold()}
          >
            {phase === "holding" ? "Keep holding… 🎁" : "Press & hold to open"}
          </button>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-pine-soft" aria-hidden>
            <div
              className="h-full bg-gold"
              style={{
                width: phase === "holding" ? "100%" : "0%",
                transition: phase === "holding" ? `width ${HOLD_MS}ms linear` : "none",
              }}
            />
          </div>
          <p className="mt-3 text-sm text-cocoa-soft">
            <Hand className="text-lg">It closes again by itself after 10 seconds.</Hand>
          </p>
        </>
      ) : (
        <>
          {giftee?.wishlist ? (
            <div className="mt-6 rounded-2xl bg-gold-soft px-4 py-3 text-left">
              <p className="text-sm font-semibold">Their wishlist</p>
              <p className="mt-1 whitespace-pre-wrap break-words">{giftee.wishlist}</p>
            </div>
          ) : (
            <p className="mt-6 text-sm text-cocoa-soft">No wishlist yet. Send them an anonymous note below to ask!</p>
          )}
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-cream" aria-hidden>
            <div className="countdown-bar h-full bg-berry" style={{ "--reveal-ms": `${SHOW_MS}ms` } as CSSProperties} />
          </div>
          <Button variant="ghost" size="md" className="mt-4 w-full" onClick={hide}>
            Hide now 🙈
          </Button>
        </>
      )}
    </Card>
  );
}
