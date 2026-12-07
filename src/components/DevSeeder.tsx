"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { exportPrivateKey, exportPublicKey, generateKeyPair } from "@/lib/crypto";
import { adminLink, personalLink, saveAdminToken, type Identity } from "@/lib/identity";
import { Button, Card, ErrorNote, Hand } from "./ui";

/**
 * Seed mode: builds a room full of fake elves using the normal public API and
 * the normal browser crypto, so the whole flow can be tried on one machine.
 * Each fake elf gets a "tab" personal link: opening it stores that identity in
 * sessionStorage for that tab only, so several elves can be open side by side.
 */

const ELVES: { name: string; wishlist: string }[] = [
  { name: "Rudolph", wishlist: "A nose warmer and some carrot cake 🥕" },
  { name: "Dasher", wishlist: "Running socks, size M" },
  { name: "Cupid", wishlist: "Anything heart-shaped 💘" },
  { name: "Comet", wishlist: "A star map or a telescope keychain" },
  { name: "Blitzen", wishlist: "" },
];

interface Seed {
  code: string;
  adminToken: string;
  elves: Identity[];
}

export function DevSeeder() {
  const [seed, setSeed] = useState<Seed | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      setProgress("Creating room…");
      const date = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
      const { code, adminToken } = await api.createRoom({ name: "North Pole Test Party", budget: "$25", exchangeDate: date });
      saveAdminToken(code, adminToken);

      const elves: Identity[] = [];
      for (const elf of ELVES) {
        setProgress(`Making keys for ${elf.name}…`);
        const kp = await generateKeyPair();
        const [pk, sk] = await Promise.all([exportPublicKey(kp.publicKey), exportPrivateKey(kp.privateKey)]);
        const res = await api.join(code, { name: elf.name, publicKey: pk });
        const id: Identity = { v: 1, code, pid: res.participantId, token: res.participantToken, name: elf.name, sk, pk };
        if (elf.wishlist) await api.updateWishlist(id, elf.wishlist);
        elves.push(id);
      }
      setProgress("Keeping Dasher & Cupid apart…");
      await api.setExclusions(code, [[elves[1].pid, elves[2].pid]], adminToken);
      setSeed({ code, adminToken, elves });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Seeding failed.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  return (
    <div className="space-y-5">
      <header className="text-center">
        <h1 className="text-3xl font-semibold text-berry">🛠️ Dev seed mode</h1>
        <p className="mt-1">
          <Hand className="text-xl text-pine">Try the whole flow with a room full of fake elves.</Hand>
        </p>
      </header>

      <Card>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>Seed a room with 5 elves (with keys, wishlists and a &quot;keep apart&quot; pair).</li>
          <li>Open the room as organiser, join as yourself if you like, then tap <strong>Draw names</strong>.</li>
          <li>Open an elf&apos;s link in a new tab to see what they see. Each tab keeps its own identity.</li>
        </ol>
        <Button className="mt-4 w-full" onClick={run} busy={busy}>
          {busy ? progress || "Seeding…" : seed ? "Seed another room" : "Seed a test room 🌱"}
        </Button>
        <ErrorNote>{error}</ErrorNote>
      </Card>

      {seed && (
        <Card tone="pine">
          <h2 className="text-xl font-semibold">Room {seed.code} is ready</h2>
          <a
            className="mt-3 flex min-h-12 items-center justify-center rounded-2xl bg-berry px-4 font-semibold text-white"
            href={adminLink(seed.code, seed.adminToken)}
          >
            Open as organiser 🎩
          </a>
          <ul className="mt-4 space-y-2">
            {seed.elves.map((e) => (
              <li key={e.pid}>
                <a
                  className="flex min-h-12 items-center justify-between rounded-2xl bg-paper px-4 font-medium ring-1 ring-cocoa/10"
                  href={personalLink(e, { tab: true })}
                  target="_blank"
                  rel="noreferrer"
                >
                  <span>Open as {e.name}</span>
                  <span aria-hidden>↗</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-cocoa-soft">
            These links contain each elf&apos;s private key. That&apos;s fine for fake elves, never for real ones.
          </p>
        </Card>
      )}
    </div>
  );
}
