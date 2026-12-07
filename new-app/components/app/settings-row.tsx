import { cn } from '@/lib/utils'

/**
 * The settings-page shape (DESIGN-RULES §4: "a settings page is grouped
 * rows with toggles"). SettingsGroup is a titled section of ruled rows;
 * SettingsRow is one 48px-minimum row — label + plain-language
 * description on the left, the control on the right. Pages built from
 * these read as settings everywhere (audit W27).
 */

export function SettingsGroup({
  title,
  description,
  children,
  className,
}: {
  title?: string
  description?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn('flex flex-col gap-3', className)}>
      {(title || description) && (
        <div className="flex flex-col gap-0.5">
          {title && <h2 className="text-section-title font-semibold">{title}</h2>}
          {description && <p className="max-w-prose text-sm text-muted-foreground">{description}</p>}
        </div>
      )}
      <div className="divide-y divide-border rounded-card border border-border bg-card px-4">{children}</div>
    </section>
  )
}

export function SettingsRow({
  label,
  description,
  children,
  className,
}: {
  label: string
  description?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3', className)}>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        {description && <span className="text-meta leading-relaxed text-muted-foreground">{description}</span>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  )
}
