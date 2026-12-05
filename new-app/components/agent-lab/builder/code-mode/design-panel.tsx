'use client'

/**
 * Design panel (Tony t2395u): the app's theme variables (colors, fonts, radius, spacing in one theme file as CSS variables).
 * Pickers update the open preview instantly (postMessage to the overlay when the preview has one) and Save writes the values
 * straight into the theme file (no AI call), committed so History/rollback show it and the agent is told next turn.
 */
import { Loader2, Palette, Save } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { DESIGN_COLOR, FONT_CHOICES, isFontVar } from '@/lib/agent-lab/builder-code'
import { codeAction } from './api'

type ThemeVar = { name: string; value: string; file: string }

export function DesignPanel({ chat, app, rev = 0, running, onLive, onSaved }: { chat: string; app: string | null; rev?: number; running: boolean; onLive: (name: string, value: string) => void; onSaved: () => void }) {
  const [vars, setVars] = useState<ThemeVar[] | null>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // LC12: re-read the theme whenever the project's files change (rev: Undo, Redo, restore, hand edit, agent turn, new preview
  // version), not only when the panel opens; unsaved picks are never overwritten.
  const dirty = Object.keys(draft).length > 0
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  const shown = useRef<string | null>(null)
  useEffect(() => {
    if (!app) return
    const key = `${chat}|${app}`
    if (shown.current === key && dirtyRef.current) return
    let live = true
    if (shown.current !== key) setVars(null)
    shown.current = key
    setErr(null)
    codeAction<{ vars: ThemeVar[] }>(chat, 'theme', { app })
      .then((d) => live && setVars(d.vars))
      .catch((e) => live && (setErr(e instanceof Error ? e.message : String(e)), setVars([])))
    return () => {
      live = false
    }
  }, [chat, app, rev])
  if (!app) return <p className="p-6 text-sm text-muted-foreground">The design settings show here once the first version is live.</p>
  if (!vars) return <p className="p-6 text-sm text-muted-foreground"><Loader2 className="mr-2 inline size-4 animate-spin" />Reading the theme…</p>
  const set = (name: string, value: string) => {
    setDraft((d) => ({ ...d, [name]: value }))
    onLive(name, value)
  }
  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      await codeAction(chat, 'theme', { app, set: draft })
      setVars((v) => v?.map((x) => (draft[x.name] ? { ...x, value: draft[x.name] } : x)) ?? v)
      setDraft({})
      onSaved()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mx-auto max-w-xl space-y-4 p-4 text-sm" data-builder="design">
      <div className="flex items-center gap-2">
        <Palette className="size-4 text-primary" />
        <h2 className="font-medium">Design</h2>
        <span className="text-xs text-muted-foreground">Changes show in the preview at once. Save writes them to your site.</span>
      </div>
      {!vars.length ? (
        <p className="text-muted-foreground">{err ?? 'This project has no theme settings yet. Ask the agent: "Put the colors and fonts in a theme file".'}</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {vars.map((v) => {
            const value = draft[v.name] ?? v.value
            const label = v.name.replace(/^--/, '').replace(/[-_]/g, ' ')
            return (
              <li key={v.name} className="flex items-center gap-3 px-3 py-2" data-var={v.name}>
                <span className="min-w-0 flex-1 truncate capitalize">{label}</span>
                {DESIGN_COLOR.test(value) ? (
                  <>
                    <input type="color" value={value.length === 4 ? `#${[...value.slice(1)].map((c) => c + c).join('')}` : value.slice(0, 7)} onChange={(e) => set(v.name, e.target.value)} className="h-8 w-12 cursor-pointer rounded border border-border bg-transparent" aria-label={label} />
                    <code className="w-20 text-xs text-muted-foreground">{value}</code>
                  </>
                ) : isFontVar(v.name) ? (
                  <select value={value} onChange={(e) => set(v.name, e.target.value)} className="h-8 max-w-56 rounded-md border border-border bg-background px-1 text-xs" aria-label={label}>
                    {[value, ...FONT_CHOICES.filter((f) => f !== value)].map((f) => <option key={f} value={f}>{f.split(',')[0].replace(/"/g, '')}</option>)}
                  </select>
                ) : (
                  <input value={value} onChange={(e) => set(v.name, e.target.value)} className="h-8 w-32 rounded-md border border-border bg-background px-2 text-xs" aria-label={label} />
                )}
              </li>
            )
          })}
        </ul>
      )}
      {err && vars.length ? <p className="text-xs text-destructive">{err}</p> : null}
      {vars.length ? (
        <div className="flex gap-2">
          <Button size="sm" onClick={() => void save()} disabled={!dirty || busy || running} title={running ? 'Wait for the agent to finish' : undefined} data-design-save>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save design
          </Button>
          {dirty ? <Button size="sm" variant="ghost" onClick={() => { for (const v of vars) if (draft[v.name]) onLive(v.name, v.value); setDraft({}) }}>Reset</Button> : null}
        </div>
      ) : null}
    </div>
  )
}
