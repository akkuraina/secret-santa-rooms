const COLORS = ["#e23b3b", "#f2c14e", "#3fa16b", "#5aa9e6", "#e86fb0"];

/** A swag of twinkling fairy lights across the top of the page. */
export function StringLights() {
  const bulbs = Array.from({ length: 24 }, (_, i) => i);
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-20 h-12 overflow-hidden">
      <svg className="absolute inset-x-0 top-0 h-6 w-full" preserveAspectRatio="none" viewBox="0 0 100 10">
        <path
          d="M0 2 Q 6.25 8 12.5 2 T 25 2 T 37.5 2 T 50 2 T 62.5 2 T 75 2 T 87.5 2 T 100 2"
          fill="none"
          stroke="#153f28"
          strokeWidth="0.6"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="absolute inset-x-0 top-0 flex justify-between px-[1%]">
        {bulbs.map((i) => {
          // Follow the wire's curve: 8 scallops across the width.
          const t = (i + 0.5) / bulbs.length;
          const y = 4 + Math.abs(Math.sin(t * Math.PI * 8)) * 12;
          const color = COLORS[i % COLORS.length];
          return (
            <span
              key={i}
              className="flex flex-col items-center"
              style={{ transform: `translateY(${y}px) rotate(${i % 2 ? 8 : -8}deg)` }}
            >
              <span className="h-1.5 w-1.5 rounded-sm bg-pine-dark" />
              <span
                className="block h-3.5 w-2.5 rounded-b-full rounded-t-[40%] motion-safe:animate-twinkle"
                style={{ backgroundColor: color, color, animationDelay: `${(i % 5) * 0.45}s` }}
              />
            </span>
          );
        })}
      </div>
    </div>
  );
}
