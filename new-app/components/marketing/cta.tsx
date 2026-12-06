import Link from 'next/link'
import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

const base =
  'group inline-flex items-center justify-center gap-2 rounded-md px-5 text-sm font-medium outline-none transition-all duration-300 ease-[cubic-bezier(0.25,1,0.5,1)] focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px'

export function PrimaryCta({
  href,
  children,
  className,
}: {
  href: string
  children: ReactNode
  className?: string
}) {
  return (
    <Link
      href={href}
      className={cn(
        base,
        'h-11 bg-primary text-primary-foreground shadow-sm hover:bg-[#3d26d9] hover:shadow-md',
        className,
      )}
    >
      {children}
    </Link>
  )
}

export function SecondaryCta({
  href,
  children,
  className,
}: {
  href: string
  children: ReactNode
  className?: string
}) {
  return (
    <Link
      href={href}
      className={cn(
        base,
        'h-11 border border-border bg-card text-foreground shadow-xs hover:border-foreground/20 hover:shadow-sm',
        className,
      )}
    >
      {children}
    </Link>
  )
}

export function TextCta({
  href,
  children,
  className,
}: {
  href: string
  children: ReactNode
  className?: string
}) {
  return (
    <Link
      href={href}
      className={cn(
        'inline-flex items-center gap-1.5 text-sm font-medium text-foreground underline-offset-4 hover:underline outline-none focus-visible:ring-3 focus-visible:ring-ring/50 rounded-sm',
        className,
      )}
    >
      {children}
    </Link>
  )
}
