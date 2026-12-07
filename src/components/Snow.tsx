import type { CSSProperties } from "react";

/**
 * Gentle falling snow. Positions are deterministic (golden-ratio spacing) so
 * server and client render identically. Hidden entirely when the user prefers
 * reduced motion (see globals.css).
 */
const FLAKES = Array.from({ length: 28 }, (_, i) => {
  const r = (n: number) => ((i + 1) * n) % 1;
  return {
    left: `${(r(0.618034) * 100).toFixed(2)}%`,
    size: 0.6 + r(0.754877) * 0.9,
    duration: 11 + r(0.569840) * 12,
    delay: -r(0.414214) * 20,
    drift: `${Math.round((r(0.302776) - 0.5) * 80)}px`,
    opacity: 0.45 + r(0.236068) * 0.5,
  };
});

export function Snow() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {FLAKES.map((f, i) => (
        <span
          key={i}
          className="snowflake"
          style={
            {
              left: f.left,
              fontSize: `${f.size}rem`,
              opacity: f.opacity,
              animationDuration: `${f.duration}s`,
              animationDelay: `${f.delay}s`,
              "--drift": f.drift,
            } as CSSProperties
          }
        >
          ❄
        </span>
      ))}
    </div>
  );
}
