/**
 * The one vivid moving element (Stripe study lesson: "one vivid moving element, plus restraint everywhere else").
 * An original crisp diagonal colour band (Harbor palette: navy, blue, sky, teal, mint) cut across the top right of the hero; the
 * colour inside drifts slowly. Pure CSS: the drift moves a transformed layer, so it stays on the compositor.
 */
export function HeroRibbon() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[46rem] overflow-hidden">
      <div className="tv-band absolute inset-0">
        <div className="tv-band-fill absolute -inset-[25%]" />
      </div>
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-background" />
      <style>{`
        .tv-band {
          clip-path: polygon(50% 0, 100% 0, 100% 50%, 54% 74%);
          opacity: 0.92;
        }
        @media (max-width: 1023px) {
          .tv-band { clip-path: polygon(30% 0, 100% 0, 100% 38%, 0 58%); opacity: 0.55; }
        }
        /* Phone: the band stays a corner accent above the headline instead of running under the body copy. */
        @media (max-width: 639px) {
          .tv-band { clip-path: polygon(48% 0, 100% 0, 100% 19%); opacity: 0.6; }
        }
        .tv-band-fill {
          background:
            radial-gradient(28% 38% at 30% 42%, #1e3a8a 0%, transparent 72%),
            radial-gradient(30% 40% at 52% 30%, #2563eb 0%, transparent 72%),
            radial-gradient(28% 36% at 64% 52%, #38bdf8 0%, transparent 72%),
            radial-gradient(26% 34% at 78% 34%, #2dd4bf 0%, transparent 72%),
            radial-gradient(30% 40% at 86% 58%, #a7f3d0 0%, transparent 72%),
            linear-gradient(120deg, #3b82f6, #38bdf8 55%, #5eead4);
          animation: tv-band-drift 16s cubic-bezier(0.45, 0, 0.55, 1) infinite alternate;
          will-change: transform;
        }
        @keyframes tv-band-drift {
          0% { transform: translate3d(0, 0, 0) rotate(0deg) scale(1); }
          50% { transform: translate3d(-6%, 4%, 0) rotate(4deg) scale(1.06); }
          100% { transform: translate3d(5%, -3%, 0) rotate(-3deg) scale(1.02); }
        }
        @media (prefers-reduced-motion: reduce) { .tv-band-fill { animation: none; } }
      `}</style>
    </div>
  )
}
