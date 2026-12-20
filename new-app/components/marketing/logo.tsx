import Link from 'next/link'
import { hrefs } from './links'
import { cn } from '../../lib/utils'
import { Wordmark } from '../brand/wordmark'

/** Transovo AI typographic wordmark (no square mark; Tony t2751u), with an optional small label under it. */
export function MarketingLogo({
  href = hrefs.home,
  className,
  sub,
}: {
  href?: string
  className?: string
  /** Optional small label under the wordmark (e.g. "Clips" on the Clips pages). */
  sub?: string
}) {
  return (
    <Link
      href={href}
      className={cn(
        'min-h-[44px]',
        'group inline-flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        className,
      )}
    >
      <span className="flex flex-col leading-none">
        <Wordmark className="text-[1.2rem]" />
        {sub ? (
          <span className="mt-0.5 font-mono text-[0.65rem] uppercase tracking-[0.14em] text-muted-foreground">{sub}</span>
        ) : null}
      </span>
    </Link>
  )
}
