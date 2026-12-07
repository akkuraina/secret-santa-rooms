"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import { saveAdminToken } from "@/lib/identity";
import { createRoomSchema, roomCodeSchema } from "@/lib/schemas";
import { Button, Card, ErrorNote, Input, Label } from "./ui";

const subscribe = () => () => {};
const getRooms = () => {
  try {
    return localStorage.getItem("ssr:rooms") ?? "[]";
  } catch {
    return "[]";
  }
};

export function HomeClient() {
  const router = useRouter();
  const [tab, setTab] = useState<"create" | "join">("create");
  const roomsJson = useSyncExternalStore(subscribe, getRooms, () => "[]");
  const rooms: string[] = (() => {
    try {
      return JSON.parse(roomsJson);
    } catch {
      return [];
    }
  })();

  return (
    <>
      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-2xl bg-paper p-1 ring-1 ring-cocoa/10">
        {(["create", "join"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`min-h-12 rounded-xl font-semibold transition ${tab === t ? "bg-berry text-white shadow" : "text-cocoa-soft"}`}
          >
            {t === "create" ? "🎄 Create a room" : "🔑 Join with code"}
          </button>
        ))}
      </div>

      {tab === "create" ? <CreateForm onCreated={(code) => router.push(`/room/${code}`)} /> : <JoinCode onGo={(code) => router.push(`/room/${code}`)} />}

      {rooms.length > 0 && (
        <Card>
          <h2 className="font-semibold">Your rooms on this device</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {rooms.map((c) => (
              <li key={c}>
                <Link
                  href={`/room/${c}`}
                  className="inline-flex min-h-11 items-center rounded-xl bg-cream px-4 font-mono font-semibold tracking-widest ring-1 ring-cocoa/10"
                >
                  {c}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function CreateForm({ onCreated }: { onCreated: (code: string) => void }) {
  const [name, setName] = useState("");
  const [budget, setBudget] = useState("");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = createRoomSchema.safeParse({ name, budget, exchangeDate: date });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    try {
      const { code, adminToken } = await api.createRoom({ name, budget, exchangeDate: date });
      saveAdminToken(code, adminToken);
      try {
        sessionStorage.setItem(`ssr:fresh:${code}`, "1");
      } catch {}
      onCreated(code);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create the room.");
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <Label htmlFor="room-name">Room name</Label>
          <Input id="room-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Office Elves 2026" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="budget" hint="(optional)">Budget</Label>
            <Input id="budget" value={budget} maxLength={30} onChange={(e) => setBudget(e.target.value)} placeholder="₹1000" />
          </div>
          <div>
            <Label htmlFor="date" hint="(optional)">Exchange date</Label>
            <Input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-2 text-base" />
          </div>
        </div>
        <Button type="submit" className="w-full" busy={busy}>
          {busy ? "Building your workshop…" : "Create room ✨"}
        </Button>
      </form>
      <ErrorNote>{error}</ErrorNote>
    </Card>
  );
}

function JoinCode({ onGo }: { onGo: (code: string) => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <Card>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const parsed = roomCodeSchema.safeParse(code);
          if (!parsed.success) return setError("Room codes are 6 letters/numbers, like K7QMXP.");
          onGo(parsed.data);
        }}
        className="space-y-4"
      >
        <div>
          <Label htmlFor="code">Room code</Label>
          <Input
            id="code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            maxLength={6}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            placeholder="K7QMXP"
            className="text-center font-mono text-2xl tracking-[0.3em]"
          />
        </div>
        <Button type="submit" variant="secondary" className="w-full">
          Let me in 🚪
        </Button>
      </form>
      <ErrorNote>{error}</ErrorNote>
    </Card>
  );
}
