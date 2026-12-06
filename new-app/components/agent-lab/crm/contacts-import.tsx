'use client'

/**
 * CSV import (test pass Dec 6 2026, C11): pick a file, map its columns, choose what happens to people you already have, import.
 * Dedupe happens in the CRM service: same phone (then same email) = same person; blanks are filled, nothing is overwritten.
 * The agent does the same with `crm import file.csv`.
 */
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { FileSpreadsheet, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { crm } from '@/lib/customers/client'
import type { ContactList } from '@/lib/customers/types'
import { cn } from '@/lib/utils'
import { Drawer, FieldLabel, inputCls } from './ui'

const TARGETS = [
  { value: '', label: "Don't import" },
  { value: 'name', label: 'Full name' },
  { value: 'first_name', label: 'First name' },
  { value: 'last_name', label: 'Last name' },
  { value: 'phone', label: 'Phone' },
  { value: 'email', label: 'Email' },
  { value: 'tags', label: 'Tags (; or , separated)' },
  { value: 'company', label: 'Company' },
  { value: 'title', label: 'Job title' },
  { value: 'lifecycle', label: 'Stage (lead, prospect, customer, past)' },
  { value: 'lead_source', label: 'Lead source' },
  { value: 'address', label: 'Address' },
  { value: 'city', label: 'City' },
  { value: 'state', label: 'State' },
  { value: 'zip', label: 'ZIP' },
  { value: 'custom', label: 'Custom field (keeps the header as its name)' },
]

/** RFC 4180-ish CSV parser: quotes, escaped quotes, CRLF, BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  const t = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]
    if (q) {
      if (ch === '"') {
        if (t[i + 1] === '"') {
          cell += '"'
          i++
        } else q = false
      } else cell += ch
    } else if (ch === '"') q = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++
      row.push(cell)
      cell = ''
      if (row.some((c) => c.trim())) rows.push(row)
      row = []
    } else cell += ch
  }
  row.push(cell)
  if (row.some((c) => c.trim())) rows.push(row)
  return rows
}

function guess(h: string): string {
  const k = h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
  const map: Record<string, string> = {
    name: 'name', full_name: 'name', contact: 'name', contact_name: 'name', first_name: 'first_name', first: 'first_name', firstname: 'first_name', given_name: 'first_name',
    last_name: 'last_name', last: 'last_name', lastname: 'last_name', surname: 'last_name', family_name: 'last_name', phone: 'phone', phone_number: 'phone', mobile: 'phone',
    cell: 'phone', mobile_phone: 'phone', telephone: 'phone', email: 'email', email_address: 'email', e_mail: 'email', tags: 'tags', tag: 'tags', labels: 'tags',
    company: 'company', company_name: 'company', organization: 'company', business: 'company', title: 'title', job_title: 'title', stage: 'lifecycle', lifecycle: 'lifecycle',
    status: 'lifecycle', lead_source: 'lead_source', source: 'lead_source', address: 'address', street: 'address', city: 'city', state: 'state', zip: 'zip', zip_code: 'zip', postal_code: 'zip',
  }
  if (map[k]) return map[k]
  if (k.startsWith('custom_')) return 'custom'
  return ''
}

type Result = { created: number; updated: number; skipped: number; errors: { row: number; error: string }[] }

export function ImportDrawer({ open, onClose, lists, onDone }: { open: boolean; onClose: () => void; lists: ContactList[]; onDone: () => void }) {
  const [file, setFile] = useState<string | null>(null)
  const [rows, setRows] = useState<string[][]>([])
  const [map, setMap] = useState<string[]>([])
  const [mode, setMode] = useState<'update' | 'skip'>('update')
  const [listId, setListId] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Result | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const header = rows[0] ?? []
  const data = rows.slice(1)
  const hasPhone = map.includes('phone') || map.includes('email') // a phone OR an email column is enough

  function reset() {
    setFile(null)
    setRows([])
    setMap([])
    setDone(null)
    setErr(null)
  }
  async function pick(f: File | undefined) {
    if (!f) return
    reset()
    if (f.size > 10 * 1024 * 1024) return setErr('That file is over 10 MB. Split it into smaller files.')
    const parsed = parseCsv(await f.text())
    if (parsed.length < 2) return setErr('No rows found. The first row should be column names.')
    if (parsed.length - 1 > 20000) return setErr('At most 20,000 rows per import.')
    setFile(f.name)
    setRows(parsed)
    setMap(parsed[0].map(guess))
  }
  const records = useMemo(
    () =>
      data.map((r) => {
        const o: Record<string, unknown> = {}
        const custom: Record<string, string> = {}
        map.forEach((t, i) => {
          const v = (r[i] ?? '').trim()
          if (!t || !v) return
          if (t === 'custom') custom[header[i].trim().toLowerCase().replace(/^custom[._ ]?/, '').replace(/[^a-z0-9]+/g, '_')] = v
          else o[t] = v
        })
        if (Object.keys(custom).length) o.custom = custom
        return o
      }),
    [data, map, header],
  )
  async function run() {
    setBusy(true)
    setErr(null)
    const tot: Result = { created: 0, updated: 0, skipped: 0, errors: [] }
    try {
      for (let i = 0; i < records.length; i += 500) {
        const r = await crm<Result>('contacts/import', { method: 'POST', body: { rows: records.slice(i, i + 500), update_existing: mode === 'update', list_id: listId || undefined } })
        tot.created += r.created
        tot.updated += r.updated
        tot.skipped += r.skipped
        tot.errors.push(...r.errors.map((e) => ({ row: e.row + i + 1, error: e.error })))
      }
      setDone(tot)
      toast.success(`Imported ${tot.created} new, ${tot.updated} matched existing`)
      onDone()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Import failed')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Drawer
      open={open}
      onClose={() => (reset(), onClose())}
      title="Import contacts"
      description="Upload a CSV. People you already have (same phone, or same email) are matched, never duplicated."
      width={620}
      footer={
        done ? (
          <Button onClick={() => (reset(), onClose())}>Done</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={() => (reset(), onClose())}>Cancel</Button>
            <Button onClick={() => void run()} disabled={busy || !rows.length || !hasPhone}>
              <Upload className="size-4" />
              {busy ? 'Importing…' : rows.length ? `Import ${data.length.toLocaleString()} row${data.length === 1 ? '' : 's'}` : 'Import'}
            </Button>
          </>
        )
      }
    >
      {done ? (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            {[
              ['New', done.created],
              ['Matched existing', done.updated],
              ['Skipped', done.skipped],
            ].map(([l, n]) => (
              <div key={l as string} className="rounded-xl border border-border bg-gradient-to-br from-primary/[0.06] to-chart-2/[0.06] px-4 py-3">
                <p className="text-2xl font-light tabular-nums">{(n as number).toLocaleString()}</p>
                <p className="text-meta text-muted-foreground">{l}</p>
              </div>
            ))}
          </div>
          {done.errors.length ? (
            <div>
              <p className="text-sm font-medium text-destructive">{done.errors.length} row{done.errors.length === 1 ? '' : 's'} not imported</p>
              <ul className="mt-1 max-h-48 overflow-y-auto text-[13px] text-muted-foreground">
                {done.errors.slice(0, 100).map((e) => (
                  <li key={e.row}>Row {e.row}: {e.error}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-5">
          <label className={cn('flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border px-6 py-8 text-center transition-colors hover:border-primary/50 hover:bg-primary/[0.03]', file && 'py-5')}>
            <span className="grid size-10 place-items-center rounded-lg bg-gradient-to-br from-[#1652f0] to-[#2dd4bf] text-white shadow-sm">
              <FileSpreadsheet className="size-5" />
            </span>
            <span className="text-sm font-medium">{file ?? 'Choose a CSV file'}</span>
            <span className="text-meta text-muted-foreground">{file ? `${data.length.toLocaleString()} rows, ${header.length} columns. Pick another file to replace it.` : 'First row = column names. Map a Phone or an Email column (either one is enough).'}</span>
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} aria-label="CSV file" />
          </label>
          {err ? <p className="text-sm text-destructive">{err}</p> : null}
          {rows.length ? (
            <>
              <div>
                <h3 className="mb-2 text-[13px] font-medium">Match your columns</h3>
                <div className="divide-y divide-border rounded-xl border border-border">
                  {header.map((h, i) => (
                    <div key={i} className="grid grid-cols-[1fr_1fr] items-center gap-3 px-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{h || `Column ${i + 1}`}</p>
                        <p className="truncate text-meta text-muted-foreground">{data.slice(0, 3).map((r) => r[i]).filter(Boolean).join(' · ') || 'empty'}</p>
                      </div>
                      <select value={map[i] ?? ''} onChange={(e) => setMap(map.map((m, j) => (j === i ? e.target.value : m)))} className={inputCls} aria-label={`Field for ${h}`}>
                        {TARGETS.map((t) => (
                          <option key={t.value} value={t.value}>{t.label}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
                {!hasPhone ? <p className="mt-2 text-sm text-destructive">Match a column to Phone or Email (either one is enough).</p> : null}
              </div>
              <div>
                <FieldLabel>People you already have</FieldLabel>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['update', 'Fill in their blank details'],
                      ['skip', 'Leave them as they are'],
                    ] as const
                  ).map(([v, l]) => (
                    <button key={v} type="button" aria-pressed={mode === v} onClick={() => setMode(v)} className={cn('rounded-full border px-3 py-1 text-[13px]', mode === v ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground')}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <FieldLabel htmlFor="imp-list" hint="Optional">Also add everyone to a list</FieldLabel>
                <select id="imp-list" value={listId} onChange={(e) => setListId(e.target.value)} className={inputCls}>
                  <option value="">No list</option>
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
              </div>
            </>
          ) : null}
        </div>
      )}
    </Drawer>
  )
}
