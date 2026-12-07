'use client'

/**
 * Deals > Pipeline settings (test pass Dec 6 2026, D2 + D3): add, rename, recolor, reorder and archive stages, and the
 * built-in "Deal won" automation shown as a real, owner-controlled setting (texting the customer is OFF until you turn it on).
 * Agent twin: `crm stage add|set|archive|order`, `crm settings [set ...]`.
 */
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Archive, ArrowDown, ArrowUp, Bot, CheckSquare, MessageSquareText, Plus, Trophy, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/app/confirm-dialog'
import { crm, useCrm } from '@/lib/customers/client'
import type { Pipeline, Stage } from '@/lib/customers/types'
import { cn } from '@/lib/utils'
import { Drawer, FieldLabel, inputCls } from './ui'

type WonCfg = { text_enabled: boolean; text_message: string; task_enabled: boolean; task_title: string; agent_followup: boolean }

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={cn('relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors', on ? 'bg-primary' : 'bg-muted-foreground/30')}
    >
      <span className={cn('inline-block size-4 rounded-full bg-white shadow transition-transform', on ? 'translate-x-[18px]' : 'translate-x-0.5')} />
    </button>
  )
}

function StageRow({ st, first, last, onMove, onSaved }: { st: Stage; first: boolean; last: boolean; onMove: (dir: -1 | 1) => void; onSaved: () => void }) {
  const [confirmArchive, setConfirmArchive] = useState(false)
  const [name, setName] = useState(st.name)
  const [prob, setProb] = useState(String(st.probability))
  useEffect(() => (setName(st.name), setProb(String(st.probability))), [st.name, st.probability])
  const open = st.kind === 'open'
  async function patch(body: Record<string, unknown>, msg: string) {
    try {
      await crm(`stages/${st.id}`, { method: 'PATCH', body })
      toast.success(msg)
      onSaved()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
      setName(st.name)
      setProb(String(st.probability))
    }
  }
  return (
    <li className="flex items-center gap-2 py-2">
      <input type="color" value={st.color} onChange={(e) => void patch({ color: e.target.value }, 'Color saved')} aria-label={`${st.name} color`} className="size-7 shrink-0 cursor-pointer rounded-md border border-border bg-transparent p-0.5" />
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() && name.trim() !== st.name && void patch({ name: name.trim() }, `Renamed to “${name.trim()}”`)}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        aria-label="Stage name"
        className={cn(inputCls, 'flex-1')}
      />
      <label className="flex items-center gap-1 text-[12px] text-muted-foreground" title="Win probability, used by the weighted forecast">
        <input
          type="number"
          min={0}
          max={100}
          value={prob}
          disabled={!open}
          onChange={(e) => setProb(e.target.value)}
          onBlur={() => prob !== String(st.probability) && void patch({ probability: Number(prob) }, 'Probability saved')}
          aria-label={`${st.name} probability`}
          className={cn(inputCls, 'w-16 px-2 text-right')}
        />
        %
      </label>
      <span className="w-10 text-right text-[12px] tabular-nums text-muted-foreground" title="Deals in this stage">{st.count}</span>
      {open ? (
        <>
          <Button variant="ghost" size="icon-xs" aria-label={`Move ${st.name} up`} disabled={first} onClick={() => onMove(-1)}><ArrowUp /></Button>
          <Button variant="ghost" size="icon-xs" aria-label={`Move ${st.name} down`} disabled={last} onClick={() => onMove(1)}><ArrowDown /></Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Archive ${st.name}`}
            title={st.count ? 'Move its deals out first' : 'Archive this stage'}
            onClick={() => setConfirmArchive(true)}
          >
            <Archive />
          </Button>
        </>
      ) : (
        <span className="w-[84px] text-right text-[11.5px] font-medium uppercase tracking-wide text-muted-foreground">{st.kind}</span>
      )}
      <ConfirmDialog
        open={confirmArchive}
        title={`Archive the “${st.name}” stage?`}
        description="It disappears from the board; its history is kept."
        confirmLabel="Archive stage"
        destructive
        onConfirm={() => {
          setConfirmArchive(false)
          void patch({ archived: true }, `Archived “${st.name}”`)
        }}
        onClose={() => setConfirmArchive(false)}
      />
    </li>
  )
}

export function PipelineSettingsDrawer({ open, onClose, pipeline, onChanged }: { open: boolean; onClose: () => void; pipeline: Pipeline | null; onChanged: () => void }) {
  const settings = useCrm<{ settings: { deal_won: WonCfg } }>(open ? 'settings' : null, ['settings'])
  const [won, setWon] = useState<WonCfg | null>(null)
  const [newStage, setNewStage] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (settings.data) setWon(settings.data.settings.deal_won)
  }, [settings.data])
  const stages = pipeline?.stages ?? []
  const openStages = stages.filter((s) => s.kind === 'open')

  async function move(id: string, dir: -1 | 1) {
    const ids = openStages.map((s) => s.id)
    const i = ids.indexOf(id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    try {
      await crm(`pipelines/${pipeline!.id}/stages/order`, { method: 'POST', body: { ids } })
      onChanged()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not reorder')
    }
  }
  async function addStage(e: React.FormEvent) {
    e.preventDefault()
    if (!newStage.trim() || !pipeline) return
    try {
      await crm(`pipelines/${pipeline.id}/stages`, { method: 'POST', body: { name: newStage.trim() } })
      toast.success(`Added “${newStage.trim()}”`)
      setNewStage('')
      onChanged()
    } catch (x) {
      toast.error(x instanceof Error ? x.message : 'Could not add the stage')
    }
  }
  async function saveWon(patch: Partial<WonCfg>) {
    if (!won) return
    const next = { ...won, ...patch }
    setWon(next)
    setSaving(true)
    try {
      const r = await crm<{ settings: { deal_won: WonCfg } }>('settings', { method: 'PATCH', body: { deal_won: patch } })
      setWon(r.settings.deal_won)
      toast.success('Deal won automation saved')
    } catch (x) {
      toast.error(x instanceof Error ? x.message : 'Could not save')
      void settings.reload()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer open={open} onClose={onClose} title="Pipeline settings" description="Stages on your board, and what happens when you win a deal." width={600}>
      <section>
        <h3 className="text-section-title font-semibold">Stages</h3>
        <p className="mt-0.5 text-[13px] text-muted-foreground">Rename, recolor or reorder. Won and Lost always stay last. Archive a stage once it has no deals.</p>
        <ul className="mt-2 divide-y divide-border">
          {stages.map((st) => (
            <StageRow
              key={st.id}
              st={st}
              first={openStages[0]?.id === st.id}
              last={openStages[openStages.length - 1]?.id === st.id}
              onMove={(d) => void move(st.id, d)}
              onSaved={onChanged}
            />
          ))}
        </ul>
        <form onSubmit={addStage} className="mt-3 flex gap-2">
          <input value={newStage} onChange={(e) => setNewStage(e.target.value)} placeholder="New stage name, e.g. Site visit" aria-label="New stage name" className={inputCls} />
          <Button type="submit" variant="outline" disabled={!newStage.trim()}>
            <Plus className="size-4" />
            Add stage
          </Button>
        </form>
      </section>

      <section className="mt-9">
        <div className="flex items-center gap-3 rounded-xl bg-gradient-to-r from-[#0e8a5f] via-[#1652f0] to-[#38bdf8] px-4 py-3 text-white shadow-sm">
          <span className="grid size-9 place-items-center rounded-lg bg-white/15"><Trophy className="size-4" /></span>
          <div>
            <h3 className="font-semibold">Deal won automation</h3>
            <p className="text-[12.5px] text-white/80">Runs when a deal moves to Won (from the board, the deal or your agent).</p>
          </div>
          <Zap className="ml-auto size-4 text-white/70" />
        </div>
        {!won ? (
          <div className="mt-4 h-40 animate-pulse rounded-xl bg-muted" />
        ) : (
          <div className="mt-3 divide-y divide-border rounded-xl border border-border">
            <div className="p-4">
              <div className="flex items-start gap-3">
                <MessageSquareText className="mt-0.5 size-4 text-chart-2" />
                <div className="flex-1">
                  <p className="text-sm font-medium">Text the customer a thank-you</p>
                  <p className="text-[12.5px] text-muted-foreground">Off unless you turn it on. Sent from your default texting number; never to anyone who opted out.</p>
                </div>
                <Switch on={won.text_enabled} onChange={(v) => void saveWon({ text_enabled: v })} label="Text the customer when a deal is won" />
              </div>
              <div className={cn('mt-3', !won.text_enabled && 'opacity-60')}>
                <FieldLabel htmlFor="won-msg" hint="{first_name} {name} {deal} {amount}">Message</FieldLabel>
                <textarea
                  id="won-msg"
                  value={won.text_message}
                  onChange={(e) => setWon({ ...won, text_message: e.target.value })}
                  onBlur={() => won.text_message.trim() && won.text_message !== settings.data?.settings.deal_won.text_message && void saveWon({ text_message: won.text_message })}
                  className={cn(inputCls, 'h-auto min-h-24 resize-y py-2 leading-relaxed')}
                  maxLength={600}
                />
              </div>
            </div>
            <div className="p-4">
              <div className="flex items-start gap-3">
                <CheckSquare className="mt-0.5 size-4 text-success" />
                <div className="flex-1">
                  <p className="text-sm font-medium">Add an onboarding task for you</p>
                  <p className="text-[12.5px] text-muted-foreground">Due the next day, linked to the deal and contact.</p>
                </div>
                <Switch on={won.task_enabled} onChange={(v) => void saveWon({ task_enabled: v })} label="Add an onboarding task when a deal is won" />
              </div>
              <div className={cn('mt-3', !won.task_enabled && 'opacity-60')}>
                <FieldLabel htmlFor="won-task" hint="{name} {deal}">Task title</FieldLabel>
                <input
                  id="won-task"
                  value={won.task_title}
                  onChange={(e) => setWon({ ...won, task_title: e.target.value })}
                  onBlur={() => won.task_title.trim() && won.task_title !== settings.data?.settings.deal_won.task_title && void saveWon({ task_title: won.task_title })}
                  className={inputCls}
                  maxLength={200}
                />
              </div>
            </div>
            <div className="flex items-start gap-3 p-4">
              <Bot className="mt-0.5 size-4 text-primary" />
              <div className="flex-1">
                <p className="text-sm font-medium">Let your agent follow up on won and lost deals</p>
                <p className="text-[12.5px] text-muted-foreground">Your agent reviews the deal and adds notes or tasks. It never texts or emails the customer about it.</p>
              </div>
              <Switch on={won.agent_followup} onChange={(v) => void saveWon({ agent_followup: v })} label="Agent follow-up on closed deals" />
            </div>
          </div>
        )}
        {saving ? <p className="mt-2 text-meta text-muted-foreground">Saving…</p> : null}
      </section>
    </Drawer>
  )
}
