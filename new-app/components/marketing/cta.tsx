import Link from 'next/link'
import type { ReactNode } from 'react'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '../../lib/utils'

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
        buttonVariants({ variant: 'default', size: 'lg' }),
        'min-h-[44px] sm:min-h-10 gap-2 px-5 shadow-xs hover:bg-[#0f3fc4]',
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
        buttonVariants({ variant: 'outline', size: 'lg' }),
        'min-h-[44px] sm:min-h-10 gap-2 px-5 bg-card hover:border-foreground/20',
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
        buttonVariants({ variant: 'link', size: 'sm' }),
        'h-auto px-0 text-sm text-foreground',
        className,
      )}
    >
      {children}
    </Link>
  )
}
