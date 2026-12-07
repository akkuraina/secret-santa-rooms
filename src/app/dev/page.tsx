import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { DevSeeder } from "@/components/DevSeeder";

export const metadata: Metadata = { title: "Dev seed · Secret Santa Rooms", robots: { index: false } };

const enabled = process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_ENABLE_DEV_SEED === "1";

export default function DevPage() {
  if (!enabled) notFound();
  return <DevSeeder />;
}
