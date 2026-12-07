import { HomeClient } from "@/components/HomeClient";
import { Hand } from "@/components/ui";

export default function Home() {
  return (
    <div className="space-y-6">
      <header className="pt-4 text-center">
        <p className="text-6xl motion-safe:animate-wiggle" aria-hidden>
          🎁
        </p>
        <h1 className="mt-2 text-4xl font-semibold text-berry">Secret Santa Rooms</h1>
        <p className="mt-2 text-lg">
          <Hand className="text-2xl text-pine">Draw names together. Nobody peeks, not even us.</Hand>
        </p>
      </header>
      <HomeClient />
      <p className="text-center text-sm text-cocoa-soft">
        Rooms melt away after 30 days. Up to 20 elves per room. ❄️
      </p>
    </div>
  );
}
