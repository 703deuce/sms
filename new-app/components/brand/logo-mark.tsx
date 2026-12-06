import { cn } from '@/lib/utils'
import { Monogram } from './wordmark'

/** The small brand mark: the typographic "T" monogram (no square, no gradient; Tony t2751u). Size it with `size-*`. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span className={cn('grid place-items-center', className)}>
      <Monogram className="text-[1.35rem]" />
    </span>
  )
}
