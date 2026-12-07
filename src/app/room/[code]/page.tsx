import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { RoomLoader } from "@/components/room/RoomLoader";
import { roomCodeSchema } from "@/lib/schemas";

export const metadata: Metadata = {
  title: "Your room · Secret Santa Rooms",
  // Room pages are private; keep them out of search engines.
  robots: { index: false, follow: false },
};

export default async function RoomPage({ params }: PageProps<"/room/[code]">) {
  const { code } = await params;
  const parsed = roomCodeSchema.safeParse(code);
  if (!parsed.success) notFound();
  return <RoomLoader code={parsed.data} />;
}
