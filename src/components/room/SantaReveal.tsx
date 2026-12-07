"use client";

import { useState } from "react";
import type { PublicRoom } from "@/lib/types";
import type { AssignmentState } from "./hooks";
import { celebrate } from "../confetti";
import { Button, Card, Hand } from "../ui";

export function SantaReveal({ room, assignment }: { room: PublicRoom; assignment: AssignmentState }) {
  const [shown, setShown] = useState(false);

  if (!room.santaRevealOpen) {
    const when = room.santaRevealOpensAt
      ? new Date(room.santaRevealOpensAt).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })
      : null;
    return (
      <Card tone="gold" className="text-center">
        <p className="text-3xl" aria-hidden>
          🎅❓
        </p>
        <p className="mt-1 font-medium">Who&apos;s your Santa?</p>
        <p className="text-sm text-cocoa-soft">
          {when ? `Find out after the party, on ${when}.` : "The organiser will unwrap all Santas after the gift exchange."}
        </p>
      </Card>
    );
  }

  const santa = assignment.status === "ready" ? assignment.santaName : null;

  return (
    <Card tone="gold" className="text-center">
      {shown && santa ? (
        <div className="motion-safe:animate-pop-in">
          <p className="text-sm text-cocoa-soft">Your Secret Santa was…</p>
          <p className="font-hand text-5xl text-pine">{santa}</p>
          <p className="mt-1">
            <Hand className="text-xl">Go say thank you! 🥰</Hand>
          </p>
        </div>
      ) : (
        <>
          <p className="font-medium">The party&apos;s over: Santas can be unmasked! 🎉</p>
          <Button
            variant="secondary"
            className="mt-4 w-full"
            disabled={!santa}
            busy={assignment.status === "loading"}
            onClick={() => {
              setShown(true);
              void celebrate();
            }}
          >
            Reveal your Santa 🎅
          </Button>
          {assignment.status === "ready" && !santa && (
            <p className="mt-2 text-sm text-cocoa-soft">Couldn&apos;t unwrap your Santa on this device.</p>
          )}
        </>
      )}
    </Card>
  );
}
