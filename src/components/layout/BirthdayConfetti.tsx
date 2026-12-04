import { useMemo, type CSSProperties } from "react";

/**
 * Lightweight CSS-only confetti burst, using SalesOps's amber palette.
 * Rendered inside the birthday modal on mount. Pieces fall + spin, then fade.
 */
const COLORS = [
  "hsl(35 92% 55%)",  // primary amber
  "hsl(25 95% 50%)",  // deep orange
  "hsl(45 95% 65%)",  // light amber
  "hsl(35 80% 45%)",  // accent
  "hsl(0 0% 100%)",   // white sparkle
];

type ConfettiStyle = CSSProperties & { "--spin": string };

export function BirthdayConfetti({ count = 80 }: { count?: number }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }).map((_, i) => {
        const left = Math.random() * 100;
        const delay = Math.random() * 0.8;
        const duration = 2.4 + Math.random() * 1.8;
        const size = 6 + Math.random() * 6;
        const rot = Math.random() * 360;
        const spin = 360 + Math.random() * 720;
        const color = COLORS[i % COLORS.length];
        const rounded = Math.random() > 0.6;
        return { left, delay, duration, size, rot, spin, color, rounded, i };
      }),
    [count]
  );

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-lg"
    >
      {pieces.map((p) => {
        const style: ConfettiStyle = {
            left: `${p.left}%`,
            width: `${p.size}px`,
            height: `${p.size * 0.4}px`,
            backgroundColor: p.color,
            borderRadius: p.rounded ? "9999px" : "1px",
            transform: `rotate(${p.rot}deg)`,
            animation: `birthday-confetti-fall ${p.duration}s cubic-bezier(0.25,0.7,0.4,1) ${p.delay}s forwards`,
            // pass spin to keyframes via CSS var
            "--spin": `${p.spin}deg`,
            opacity: 0,
        };
        return (
          <span
            key={p.i}
            className="absolute top-0 block"
            style={style}
          />
        );
      })}
      <style>{`
        @keyframes birthday-confetti-fall {
          0% { transform: translate3d(0,-20px,0) rotate(0deg); opacity: 0; }
          10% { opacity: 1; }
          100% { transform: translate3d(0, 460px, 0) rotate(var(--spin)); opacity: 0; }
        }
      `}</style>
    </div>
  );
}
