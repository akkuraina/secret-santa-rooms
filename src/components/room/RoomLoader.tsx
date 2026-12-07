"use client";

import dynamic from "next/dynamic";
import { Card, Spinner } from "../ui";

// The room UI depends on localStorage, the URL fragment and WebCrypto, so it
// renders client-side only (no server HTML that could mismatch).
const RoomClient = dynamic(() => import("./RoomClient"), {
  ssr: false,
  loading: () => (
    <Card className="flex items-center justify-center gap-3 py-12 text-cocoa-soft">
      <Spinner /> Warming up the sleigh…
    </Card>
  ),
});

export function RoomLoader({ code }: { code: string }) {
  return <RoomClient code={code} />;
}
