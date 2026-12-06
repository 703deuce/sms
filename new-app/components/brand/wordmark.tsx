import { cn } from '@/lib/utils'

/**
 * Transovo AI wordmark (Tony, Dec 5 2026, t2751u): typographic, no square or gradient. The site font (Geist), semibold,
 * slightly tight tracking; "Transovo" in the ink token (#0b1f33 light, white in dark), "AI" in the accent token
 * (Harbor #1652f0 light, lighter blue in dark). `onDark` forces the white/light-blue version on dark surfaces.
 */
export function Wordmark({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  return (
    <span
      aria-label="Transovo AI"
      role="img"
      className={cn('inline-flex items-baseline gap-[0.28em] font-sans font-semibold leading-none tracking-[-0.025em] whitespace-nowrap select-none', className)}
    >
      <span aria-hidden className={onDark ? 'text-white' : 'text-foreground'}>Transovo</span>
      <span aria-hidden className={onDark ? 'text-[#7aa2ff]' : 'text-primary'}>AI</span>
    </span>
  )
}

/** Collapsed / icon-only form: a typographic "T" in the same style, with the accent as a small full stop. */
export function Monogram({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  return (
    <span
      aria-label="Transovo AI"
      role="img"
      className={cn('inline-flex items-baseline justify-center font-sans font-semibold leading-none tracking-[-0.025em] select-none', className)}
    >
      <span aria-hidden className={onDark ? 'text-white' : 'text-foreground'}>T</span>
      <span aria-hidden className={cn('ml-[0.04em] inline-block size-[0.2em] rounded-full', onDark ? 'bg-[#7aa2ff]' : 'bg-primary')} />
    </span>
  )
}
