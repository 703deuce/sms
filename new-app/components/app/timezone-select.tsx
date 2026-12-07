import { cn } from '@/lib/utils'

/**
 * The shared full-IANA timezone select (elevation pass, cross-cutting #4).
 * Replaces the three inconsistent patterns the audit found (W11): a
 * hard-coded 9-entry list, a free-text field where a typo silently broke
 * reports, and read-only displays. The common US zones come first with
 * friendly labels; every other IANA zone follows. A current value that
 * isn't in the list is kept as its own option — never silently dropped
 * or converted to UTC.
 */

const COMMON_ZONES = [
  { id: 'America/New_York', label: 'Eastern (ET)' },
  { id: 'America/Chicago', label: 'Central (CT)' },
  { id: 'America/Denver', label: 'Mountain (MT)' },
  { id: 'America/Phoenix', label: 'Arizona (MST)' },
  { id: 'America/Los_Angeles', label: 'Pacific (PT)' },
  { id: 'America/Anchorage', label: 'Alaska (AKT)' },
  { id: 'Pacific/Honolulu', label: 'Hawaii (HT)' },
  { id: 'UTC', label: 'UTC' },
]

function buildOptions(): { id: string; label: string }[] {
  try {
    const supported = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.(
      'timeZone',
    )
    if (supported && supported.length > 0) {
      const commonIds = new Set(COMMON_ZONES.map((z) => z.id))
      const rest = supported
        .filter((z) => !commonIds.has(z))
        .sort()
        .map((z) => ({ id: z, label: z.replace(/_/g, ' ') }))
      return [...COMMON_ZONES, ...rest]
    }
  } catch {
    /* fall through to the common list */
  }
  return COMMON_ZONES
}

export const TIMEZONE_OPTIONS = buildOptions()

export function TimezoneSelect({
  value,
  onChange,
  includeDefault = false,
  defaultLabel = 'Business default',
  className,
  ariaLabel = 'Timezone',
  id,
  disabled,
}: {
  value: string
  onChange: (tz: string) => void
  /** Adds an empty-value first option (e.g. "Business default" / "Use business timezone"). */
  includeDefault?: boolean
  defaultLabel?: string
  className?: string
  ariaLabel?: string
  id?: string
  disabled?: boolean
}) {
  const known = !value || TIMEZONE_OPTIONS.some((z) => z.id === value)
  return (
    <select
      id={id}
      aria-label={ariaLabel}
      className={cn(
        'h-11 w-full rounded-[var(--radius-control)] border border-border bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50',
        className,
      )}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      {includeDefault && <option value="">{defaultLabel}</option>}
      {TIMEZONE_OPTIONS.map((z) => (
        <option key={z.id} value={z.id}>
          {z.label}
        </option>
      ))}
      {!known && <option value={value}>{value}</option>}
    </select>
  )
}
