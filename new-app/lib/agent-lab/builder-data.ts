/**
 * Builder Database tab helpers (pure, tested): turning a row into the primary-key match the launcher's data editor needs, and an
 * edit form back into column values. Cells are edited as text; Postgres casts the text to the column's type.
 */
export type CellText = Record<string, string>

/** Text shown in an edit box for one cell (null -> '', objects -> JSON). */
export function cellText(v: unknown): string {
  if (v === null || v === undefined) return ''
  return typeof v === 'object' ? JSON.stringify(v) : String(v)
}

/** The primary-key match for a row, or null when the table has no primary key (editing is then refused). */
export function rowKey(row: Record<string, unknown>, pk: string[] | undefined): Record<string, unknown> | null {
  if (!pk?.length) return null
  const key: Record<string, unknown> = {}
  for (const k of pk) {
    if (!(k in row) || row[k] === null || row[k] === undefined) return null
    key[k] = row[k]
  }
  return key
}

/** Only the columns the customer changed; a box emptied by the customer becomes NULL. */
export function changedValues(row: Record<string, unknown>, draft: CellText): Record<string, string | null> {
  const out: Record<string, string | null> = {}
  for (const [k, t] of Object.entries(draft)) {
    if (t === cellText(row[k])) continue
    out[k] = t === '' ? null : t
  }
  return out
}

/** A new row: only filled boxes are sent, so ids, defaults and timestamps fill themselves in. */
export function insertValues(draft: CellText): Record<string, string> {
  return Object.fromEntries(Object.entries(draft).filter(([, t]) => t !== ''))
}
