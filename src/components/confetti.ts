export async function celebrate() {
  const confetti = (await import("canvas-confetti")).default;
  const colors = ["#b3202a", "#1f5a3a", "#d9a42b", "#fffdf8"];
  const base = { colors, disableForReducedMotion: true, zIndex: 50 };
  confetti({ ...base, particleCount: 120, spread: 75, origin: { y: 0.65 } });
  setTimeout(() => confetti({ ...base, particleCount: 60, angle: 60, spread: 60, origin: { x: 0 } }), 200);
  setTimeout(() => confetti({ ...base, particleCount: 60, angle: 120, spread: 60, origin: { x: 1 } }), 350);
}
