'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Archive, ArrowLeft, Copy, FlaskConical, LayoutTemplate, Loader2, MoreHorizontal, Pause, Play, Plus, Rocket, Settings2, Sparkles, Undo2, Workflow, X } from 'lucide-react'
import { Page } from '@/components/app/page-primitives'
import { ConfirmDialog } from '@/components/app/confirm-dialog'
import { SaveIndicator, useSaveStatus } from '@/components/app/save-state'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { AgentPanelProvider, useAgentPanel } from './agent-panel'
import { auto, AutoError, useAuto } from './api'
import { PublishDialog } from './diff-dialog'
import { FlowCanvas, type InsertSpec, type NodeRun, type NodeStat } from './graph'
import { NodePanel, type NodeActions } from './node-panel'
import { Palette, type DragItem } from './palette'
import { Picker, type Pick } from './picker'
import { ApprovalBar, RunDrawer, RunSteps, RunsTable, stepStates } from './runs'
import { SlotCard } from './slots'
import type { Automation, GraphData, Run, Step, Template, Trigger } from './types'
import { SettingsPanel, TriggerPanel } from './trigger-panel'
import { StatusPill, stepLabel, ago, describeFlow, describeStep, describeTrigger, displaySummary } from './ui'
import { useCatalog } from './use-catalog'
import { availableVars, flatten, locate } from './vars'
import { Input } from '@/components/ui/input'

/** The step tree with one step's config replaced by the panel's live merge
 * (merge, not replace: the step panel strips container paths/else from its
 * own copy, so those keys keep coming from the saved config — the same merge
 * the canvas overlay applies). Child steps live in config.paths[].steps,
 * config.else.steps, config.exits[].steps and step.fallback.steps. */
function swapStepConfig(list: Step[], id: string, live: Record<string, any>): Step[] {
  return list.map((s) => {
    let config = s.config ?? {}
    if (s.id === id) config = { ...config, ...live }
    if (Array.isArray(config.paths)) config = { ...config, paths: config.paths.map((p: any) => (p && Array.isArray(p.steps) ? { ...p, steps: swapStepConfig(p.steps, id, live) } : p)) }
    if (config.else && Array.isArray(config.else.steps)) config = { ...config, else: { ...config.else, steps: swapStepConfig(config.else.steps, id, live) } }
    if (Array.isArray(config.exits)) config = { ...config, exits: config.exits.map((e: any) => (e && Array.isArray(e.steps) ? { ...e, steps: swapStepConfig(e.steps, id, live) } : e)) }
    const fallback = s.fallback && Array.isArray(s.fallback.steps) ? { steps: swapStepConfig(s.fallback.steps, id, live) } : s.fallback
    return { ...s, config, fallback }
  })
}

/** The definition as the open panel currently holds it, for deriving the
 * header summary from the same live-merged config the canvas face uses. */
function defWithLiveConfig(au: Automation, live: { id: string; config: Record<string, any> }): { trigger: Trigger; steps: Step[]; exit: Automation['exit']; stop_on_response?: boolean; concurrency?: string } {
  const base = { exit: au.exit, stop_on_response: au.stop_on_response, concurrency: au.concurrency }
  if (live.id === 'trigger') return { ...base, trigger: { ...au.trigger, ...live.config }, steps: au.steps }
  return { ...base, trigger: au.trigger, steps: swapStepConfig(au.steps, live.id, live.config) }
}

type Sel = { kind: 'trigger' } | { kind: 'step'; id: string; path?: number | string | null } | { kind: 'settings' } | null
type View = { run: Run; mode: 'test' | 'replay' } | null

export function AutomationDetail({ id }: { id: string }) {
  return (
    <AgentPanelProvider storeKey={`auto-agent-${id}`} defaultContext={`Automation ${id}. The owner is looking at its flow page.`} defaultLabel="This automation" defaultChips={['Add a follow-up text two days later if they have not replied', 'Notify me in Slack when this runs', 'Explain what this automation does in plain words']}>
      <Suspense fallback={null}>
        <Inner id={id} />
      </Suspense>
    </AgentPanelProvider>
  )
}

function Inner({ id }: { id: string }) {
  const cat = useCatalog()
  const panel = useAgentPanel()
  const sp = useSearchParams()
  const a = useAuto<{ automation: Automation }>(`automations/${id}`, ['automation.updated'])
  const g = useAuto<{ graph: GraphData; summary: string }>(`automations/${id}/graph`, ['automation.updated'])
  const f = useAuto<{ steps: Record<string, { reached?: number; failed?: number }> }>(`automations/${id}/funnel`, ['run.updated', 'run.step'])
  const au = a.data?.automation
  // Header counters come from run history itself — the same `runs` endpoint
  // the Runs tab below reads — not from the automation payload's stats
  // block. That block is never updated when runs execute: it said "0 runs /
  // Last run Never" for an automation whose history held a completed run
  // (the list rows had the same divergence; audit W5). One source now:
  // runs?automation_id=<id>, the exact query RunsTable makes. Payload stats
  // show only while this query is still loading; if it fails, the counters
  // render as unknown rather than presenting known-stale stats as fact.
  // (Re-applied 2026-12-06 round 2: the first application, 52f68bde, was
  // silently reverted three minutes later when 853f56d4 pushed a whole-file
  // snapshot of detail.tsx taken before it. Verify this block is present
  // before blaming the data path.)
  const runsQ = useAuto<{ items: Run[] }>(`runs?automation_id=${id}&limit=50&status=all`, ['run.created', 'run.updated'])
  const runItems = runsQ.data?.items
  const headStats = runItems
    ? {
        runs: runItems.length,
        active: runItems.filter((r) => r.status === 'active' || r.status === 'waiting').length,
        failed: runItems.filter((r) => r.status === 'failed').length,
        last_run_at: runItems[0]?.created_at ?? null,
      }
    : runsQ.error
      ? null
      : (au?.stats ?? null)
  const [sel, setSel] = useState<Sel>(null)
  const [view, setView] = useState<View>(null)
  const [picker, setPicker] = useState<{ mode: 'step'; spec: InsertSpec; exitOf?: { node: string; idx: number } } | { mode: 'trigger' } | null>(null)
  const [publishOpen, setPublishOpen] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  // AU-11: drafts get a Discard. A published automation with edits goes back to its published version (server
  // discard); a draft that was never published has nothing to go back to, so discarding it archives it (restorable).
  const [discardOpen, setDiscardOpen] = useState(false)
  const [archiveAsDiscard, setArchiveAsDiscard] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [testing, setTesting] = useState(false)
  const [drawer, setDrawer] = useState<string | null>(null)
  const [tab, setTab] = useState<'flow' | 'runs'>('flow')
  const [slotsOpen, setSlotsOpen] = useState(false)
  // The open panel's in-progress config (reported by NodePanel/TriggerPanel
  // as the owner types). The canvas and the issues banner otherwise render
  // the saved definition, which only catches up when the panel's debounced
  // autosave lands — in that window a step the owner just filled in still
  // showed "Not configured" on its face. The overlay below closes the window.
  const [liveEdit, setLiveEdit] = useState<{ id: string; config: Record<string, any>; dirty: boolean } | null>(null)
  const onLive = useCallback((info: { id: string; config: Record<string, any>; dirty: boolean } | null) => setLiveEdit(info), [])
  const [dragItem, setDragItem] = useState<DragItem | null>(null)
  const [dropAfter, setDropAfter] = useState<string | null>(null)
  // Which model the AI steps run on, for the node faces: the customer's own
  // provider key when they saved one (BYOK), otherwise the platform default.
  const aiKeyQ = useAuto<{ set?: boolean; provider?: string }>('settings/ai-key')
  // The template this automation came from (for its fill-in slots), if any.
  const tplQ = useAuto<{ items: Template[] }>(au?.template_id ? 'templates' : null)

  const runParam = sp?.get('run')
  useEffect(() => {
    if (!runParam) return
    auto<{ run: Run }>(`runs/${runParam}`).then((d) => setView({ run: d.run, mode: 'replay' })).catch(() => undefined)
  }, [runParam])

  // Merge, never replace: a short pause/activate response (no stats, no trigger)
  // must not wipe the full automation the page already holds, or the next
  // render dereferences a missing field and the page crashes.
  const apply = useCallback((r: { automation?: Automation }) => {
    const ra = r.automation
    if (!ra) return
    a.setData((prev) => (prev?.automation ? { automation: { ...prev.automation, ...ra } } : { automation: ra }))
  }, [a])
  const call = useCallback(
    async <T,>(path: string, method = 'POST', body: unknown = {}): Promise<T> => {
      try {
        const r = await auto<T>(`automations/${id}${path ? `/${path}` : ''}`, { method, body })
        apply(r as { automation?: Automation })
        void g.reload()
        return r
      } catch (e) {
        toast.error(e instanceof AutoError || e instanceof Error ? e.message : 'Something went wrong')
        throw e
      }
    },
    [id, apply, g],
  )

  const steps = au?.steps ?? []
  const flat = useMemo(() => flatten(steps), [steps])
  const findStep = (sid: string) => flat.find((s) => s.id === sid)
  const stats = useMemo(() => {
    const m: Record<string, NodeStat> = {}
    for (const [k, v] of Object.entries(f.data?.steps ?? {})) m[k] = { reached: v.reached, failed: v.failed }
    return m
  }, [f.data])

  // The latest run's per-step outcome, for the node faces (status chip,
  // duration, visible error). Run steps are chronological, so the last
  // entry for a step id is its latest state.
  const runInfo = useMemo(() => {
    const m: Record<string, NodeRun> = {}
    for (const s of view?.run.steps ?? []) m[s.step_id] = { status: s.status, error: s.error, duration_ms: s.duration_ms }
    return m
  }, [view])

  // The graph the canvas draws, with the open panel's live config overlaid.
  // The overlay merges the panel's config onto its node (merge, not replace:
  // the step panel strips container paths from its own copy, so those keys
  // keep coming from the saved config) AND re-derives the node's title
  // (label) and summary from the merged config, via the client port of the
  // service's describe logic in ui.tsx. Title and summary used to be service
  // strings computed from the SAVED definition, so they lagged the face —
  // which already read the merged config — by the autosave debounce plus a
  // refetch: edit an email subject and the preview updated instantly while
  // the title (and the header summary, derived the same live way below)
  // kept quoting the previously saved subject. Now title, summary and face
  // all read the same config, for every step type.
  //
  // Two placement rules, both learned from real breakage:
  // 1. This hook sits ABOVE the loading/error early returns below, with the
  //    component's other hooks. A hook below them runs on the post-load
  //    render but not the skeleton render, React throws "Rendered more
  //    hooks than during the previous render" (#310), and the error
  //    boundary takes the whole editor down — that is what the first
  //    version of this overlay shipped as (2a90c301).
  // 2. It is memoized on the saved graph's identity, not recomputed as a
  //    plain expression per render. As a plain expression, EVERY render
  //    while a panel was open (each keystroke's state echo, every SSE
  //    refetch, every drag hover) handed the canvas a brand-new graph
  //    object, so FlowCanvas rebuilt every React Flow node — dagre layout
  //    included — and React Flow re-adopted and re-measured all of them,
  //    continuously. A node mid-re-measure can drop out of the canvas DOM
  //    for a beat, which is the transient vanishing node the editor-
  //    recovery retest saw right after a panel closed (the close flushes a
  //    save, the save's SSE event refetches, each refetch rebuilt the
  //    world). With the memo, the graph's identity changes only when the
  //    saved graph or the live edit actually changes.
  // When the panel's value equals the saved one (dirty=false) the saved
  // graph is returned untouched — the service's label/summary already
  // describe that exact config, and the identity stays stable.
  const baseGraph = view?.mode === 'replay' && view?.run.graph ? view.run.graph : g.data?.graph
  const liveGraph = useMemo(() => {
    if (!baseGraph || !liveEdit?.dirty || view?.mode === 'replay') return baseGraph
    if (!baseGraph.nodes.some((n) => n.id === liveEdit.id)) return baseGraph
    return {
      ...baseGraph,
      nodes: baseGraph.nodes.map((n) => {
        if (n.id !== liveEdit.id) return n
        const config = { ...(n.config ?? {}), ...liveEdit.config }
        if (n.id === 'trigger') {
          const text = describeTrigger(config as Trigger)
          return { ...n, config, label: text, summary: text }
        }
        const text = describeStep({ type: n.type, config })
        const nm = flat.find((f) => f.id === n.id)?.name
        return { ...n, config, summary: text, label: nm && nm.trim() ? nm : text }
      }),
    }
  }, [baseGraph, liveEdit, view, flat])

  const aiChip = aiKeyQ.data?.set
    ? `Your ${{ openai: 'OpenAI', anthropic: 'Anthropic', google: 'Google AI', deepseek: 'DeepSeek', xai: 'xAI', mistral: 'Mistral', openrouter: 'OpenRouter' }[aiKeyQ.data.provider ?? ''] ?? aiKeyQ.data.provider} key`
    : 'Ember'

  const askCtx = (extra: string) => `Automation ${id} "${au?.name ?? ''}" (${au?.status}). ${extra}`
  const ask = panel.ask

  const add = (spec: InsertSpec) => setPicker({ mode: 'step', spec })

  // The palette's add: click (or a canvas drop) creates the step right away
  // with its working defaults and opens it for editing. Default landing
  // spot: after the step you have selected, else the end of the main line.
  const addStepType = async (type: string, spec?: InsertSpec) => {
    const s = spec ?? (sel?.kind === 'step' ? { after: sel.id } : steps.length ? { after: steps[steps.length - 1].id } : { first: true })
    const r = await call<{ node_id: string }>('nodes', 'POST', { type, ...s }).catch(() => null)
    if (r?.node_id) setSel({ kind: 'step', id: r.node_id })
  }

  // The palette's Starts tab (and a Start dragged onto the canvas): picking a
  // start makes it the automation's trigger and opens it for setting up. An
  // app start needs the app picker, which drills into connected apps.
  const pickTriggerType = (type: string) => {
    if (type === 'app_event') {
      setPicker({ mode: 'trigger' })
      return
    }
    void call('', 'PATCH', { trigger: { type } }).then(() => setSel({ kind: 'trigger' })).catch(() => undefined)
  }

  // Whole-definition writes for the places the node endpoints don't address
  // yet (a wait's outcome exits). Same store, same draft: PATCH /automations
  // accepts the full steps array, and the service normalizes it on save.
  const patchSteps = useCallback(
    async (next: Step[]) => {
      await call('', 'PATCH', { steps: next })
    },
    [call],
  )
  const insertIntoExit = useCallback(
    async (waitId: string, exitIdx: number, p: Extract<Pick, { kind: 'step' }>) => {
      const next = structuredClone(steps) as Step[]
      const w = flatten(next).find((s) => s.id === waitId)
      if (!w) return
      const exits = (w.config.exits ?? []) as { key: string; steps?: Step[] }[]
      if (!exits[exitIdx]) return
      const defaults = cat?.steps.find((s) => s.type === p.type)?.defaults ?? {}
      const nid = `s_${Math.random().toString(36).slice(2, 10)}`
      exits[exitIdx].steps = [...(exits[exitIdx].steps ?? []), { id: nid, type: p.type, name: p.name, config: { ...structuredClone(defaults), ...(p.config ?? {}) } } as Step]
      w.config.exits = exits
      await patchSteps(next).catch(() => undefined)
    },
    [steps, cat, patchSteps],
  )

  const onPick = async (p: Pick) => {
    if (p.kind === 'trigger') {
      await call('', 'PATCH', { trigger: p.trigger }).catch(() => undefined)
      setSel({ kind: 'trigger' })
      return
    }
    if (picker?.mode === 'step' && picker.exitOf) {
      await insertIntoExit(picker.exitOf.node, picker.exitOf.idx, p)
      return
    }
    const spec = picker && picker.mode === 'step' ? picker.spec : {}
    const r = await call<{ node_id: string }>('nodes', 'POST', { type: p.type, config: p.config, name: p.name, ...spec }).catch(() => null)
    if (r?.node_id) setSel({ kind: 'step', id: r.node_id })
  }

  const actions: NodeActions = {
    patchNode: (nid, patch) => call(`nodes/${nid}`, 'PATCH', patch),
    patchPath: (nid, idx, patch) => call(`nodes/${nid}/paths/${idx}`, 'PATCH', patch),
    addPath: (nid) => call(`nodes/${nid}/paths`, 'POST', {}),
    removePath: (nid, idx) => call(`nodes/${nid}/paths/${idx}/remove`, 'POST', {}),
    remove: (nid) => setConfirm(nid),
    duplicate: async (nid) => {
      const s = findStep(nid)
      if (!s) return
      const r = await call<{ node_id: string }>('nodes', 'POST', { type: s.type, config: Object.fromEntries(Object.entries(s.config).filter(([k]) => k !== 'paths' && k !== 'else' && k !== 'exits')), name: s.name ? `${s.name} (copy)` : undefined, after: nid }).catch(() => null)
      if (r?.node_id) setSel({ kind: 'step', id: r.node_id })
    },
    ask: (s) => ask({ title: 'Change this step', label: `Step: ${(s.name || stepLabel(s.type)).slice(0, 60)}`, context: askCtx(`Step ${s.id} (${s.type}).`), prompt: 'Change this step so that ', placeholder: 'Say what should be different…' }),
    addInside: (nid, path) => add({ into: { node: nid, path } }),
    addAfter: (nid) => add({ after: nid }),
    move: (nid, dir) => {
      const loc = locate(steps, nid)
      if (!loc) return
      const { list, index, container } = loc
      if (container.kind === 'exit') {
        // The move endpoint doesn't address wait exits yet: reorder by writing the def.
        const j = dir === 'up' ? index - 1 : index + 1
        if (j < 0 || j >= list.length) return
        const next = structuredClone(steps) as Step[]
        const l2 = locate(next, nid)
        if (!l2) return
        const [it] = l2.list.splice(l2.index, 1)
        l2.list.splice(j, 0, it)
        void patchSteps(next).catch(() => undefined)
        return
      }
      if (dir === 'down') {
        const next = list[index + 1]
        if (next) void call(`nodes/${nid}/move`, 'POST', { after: next.id }).catch(() => undefined)
        return
      }
      if (index === 0) return
      if (index > 1) {
        void call(`nodes/${nid}/move`, 'POST', { after: list[index - 2].id }).catch(() => undefined)
        return
      }
      // Moving to the front of its list: root, a path, Otherwise, or the fallback.
      const into =
        container.kind === 'path' ? { node: container.owner.id, path: container.index }
        : container.kind === 'else' ? { node: container.owner.id, path: 'else' as const }
        : container.kind === 'fallback' ? { node: container.owner.id, path: 'fallback' as const }
        : undefined
      void call(`nodes/${nid}/move`, 'POST', into ? { first: true, into } : { first: true }).catch(() => undefined)
    },
    canMove: (nid) => {
      const loc = locate(steps, nid)
      if (!loc) return { up: false, down: false }
      return { up: loc.index > 0, down: loc.index < loc.list.length - 1 }
    },
    addInsideExit: (nid, exitIdx) => setPicker({ mode: 'step', spec: {}, exitOf: { node: nid, idx: exitIdx } }),
    removeStep: (nid) => {
      const next = structuredClone(steps) as Step[]
      const loc = locate(next, nid)
      if (!loc) return
      loc.list.splice(loc.index, 1)
      void patchSteps(next).catch(() => undefined)
    },
  }

  const graphActions = {
    add: (spec: InsertSpec) => add(spec),
    askNode: (n: { id: string; label: string; type: string }) => ask({ title: 'Change this step', label: `Step: ${n.label.slice(0, 60)}`, context: askCtx(`Step ${n.id} (${n.type}): ${n.label}`), prompt: n.type === 'trigger' ? 'Change what starts this: ' : 'Change this step so that ', placeholder: 'Say what should be different…' }),
    askEdge: (e: { source: string; target: string; label: string }) => ask({ title: 'Change this connection', label: e.label ? `Path: ${e.label}` : 'A connection between two steps', context: askCtx(`The connection from step ${e.source} to step ${e.target}${e.label ? ` (the “${e.label}” path)` : ''}.`), prompt: e.label ? `On the “${e.label}” path, ` : 'Between these two steps, ', placeholder: 'What should happen here?' }),
    selectNode: (nid: string) => setSel(nid === 'trigger' ? { kind: 'trigger' } : { kind: 'step', id: nid }),
    selectPath: (container: string, path: number | 'else' | 'fallback') => setSel({ kind: 'step', id: container, path }),
  }

  const runTest = async () => {
    setTesting(true)
    try {
      const d = await call<{ run: Run }>('test', 'POST', {})
      setView({ run: d.run, mode: 'test' })
      setTab('flow')
      toast.success(d.run.status === 'failed' ? 'Test finished with an error. Open the red step.' : 'Test ran on a sample record. Nothing was sent.')
    } catch {
      /* toast shown */
    } finally {
      setTesting(false)
    }
  }

  if (a.error && !au) {
    return (
      <Page fluid>
        <Link href="/app/agent-lab/automations" className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Automations</Link>
        <div className="rounded-xl border border-dashed border-border py-16 text-center text-sm text-muted-foreground">{a.error}</div>
      </Page>
    )
  }
  if (!au || !g.data) {
    return (
      <Page fluid>
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-10 w-96" />
        <Skeleton className="h-[34rem] rounded-xl" />
      </Page>
    )
  }

  const neverPublished = (au.version ?? 0) < 1
  const live = au.status === 'active'
  const tpl = au.template_id ? (tplQ.data?.items ?? []).find((t) => t.slug === au.template_id) : undefined
  const showReplay = view?.mode === 'replay'
  const showSlotCard = tab === 'flow' && !showReplay && !!tpl?.slots?.length && (!!au.slots_pending || slotsOpen)
  // The overlaid graph itself is computed above the early returns (the
  // liveGraph memo — see its comment for the two placement rules). Past the
  // guards above, g.data is present, so the graph is too.
  const graph = liveGraph ?? g.data.graph
  // The header summary, derived from the same live-merged config while the
  // panel holds unsaved edits (describeFlow over the definition with the
  // edited step's config swapped in); the service's summary otherwise. This
  // is a plain expression on purpose — it must stay one (rule 1 above).
  const liveSummary = liveEdit?.dirty ? describeFlow(defWithLiveConfig(au, liveEdit)) : null
  const states = view ? { trigger: 'ok', ...stepStates(view.run.steps) } : undefined
  const selStep = sel?.kind === 'step' ? findStep(sel.id) : null
  const selRuns = view && sel ? (view.run.steps ?? []).filter((s) => s.step_id === (sel.kind === 'trigger' ? 'trigger' : sel.kind === 'step' ? sel.id : '')) : []
  const vars = availableVars(cat, au.trigger, au.steps, sel?.kind === 'step' ? sel.id : undefined)
  const issues = au.issues ?? []
  // While the panel holds unsaved edits for a step, the service's issues for
  // that step describe the pre-edit definition (the same stale window as the
  // node face). They are recomputed the moment the save lands — and again,
  // for real, by the publish gate — so hold that step's issues back until
  // then rather than contradicting what the owner just typed.
  const shownIssues = liveEdit?.dirty ? issues.filter((i) => i.step_id !== liveEdit.id) : issues
  const toggleLive = async () => {
    if (live) await call('pause').catch(() => undefined)
    else if (await call('activate').then(() => true).catch(() => false)) toast.success(neverPublished ? 'Published and turned on.' : 'Turned on.')
  }

  // The node/settings panel is the shared right-side Sheet (audit W21: it
  // used to be a hand-rolled div, duplicated into both tab branches so the
  // Runs tab's Settings button had something to show). The Sheet portals, so
  // one instance at page level serves both tabs. Settings wins over the
  // run-replay view when explicitly opened — replay never swallows it.
  // modal="trap-focus": the panel holds keyboard focus, but the canvas stays
  // clickable — clicking another node switches the panel, the way the
  // builders this page is modelled on behave. Two more pieces make that
  // real: hideOverlay (SheetContent's full-screen backdrop would otherwise
  // swallow every canvas click and Base UI would read it as an outside
  // press) and disablePointerDismissal (an outside press must select, not
  // close). The panel closes only via Done/Close/Escape; switching nodes
  // unmounts the old panel, and useAutosave flushes its pending edit on
  // unmount, so a switch saves exactly like Done does.
  const sidePanel = (
    <Sheet open={!!sel} modal="trap-focus" disablePointerDismissal onOpenChange={(o) => { if (!o) setSel(null) }}>
      <SheetContent side="right" showCloseButton={false} hideOverlay className="w-full gap-0 p-0 sm:max-w-[26rem]" aria-label="Settings for the selected part of the flow">
        {sel ? (
          sel.kind === 'settings' ? (
            <SettingsPanel autoDef={au} cat={cat} vars={vars} onPatch={(p) => call('', 'PATCH', p)} onClose={() => setSel(null)} />
          ) : showReplay ? (
            <div className="flex h-full flex-col bg-card">
              <div className="flex items-center justify-between border-b border-border px-5 py-3.5"><p className="text-sm font-semibold">Run steps</p><Button variant="custom" type="button" aria-label="Close" onClick={() => setSel(null)} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted max-md:size-11"><X className="size-4" /></Button></div>
              <div className="flex-1 overflow-y-auto px-4 py-3">{view && <RunSteps run={view.run} picked={sel.kind === 'step' ? sel.id : 'trigger'} />}</div>
            </div>
          ) : sel.kind === 'trigger' ? (
            <TriggerPanel autoDef={au} label={graph.nodes.find((n) => n.id === 'trigger')?.label} cat={cat} vars={vars} onPatch={(p) => call('', 'PATCH', p)} onChange={() => setPicker({ mode: 'trigger' })} onAsk={() => ask({ title: 'Change what starts this', context: askCtx('The trigger.'), prompt: 'Change what starts this: ' })} onClose={() => setSel(null)} onLive={onLive} />
          ) : selStep ? (
            <NodePanel key={selStep.id} step={selStep as Step} autoDef={au} cat={cat} vars={vars} runs={selRuns} actions={actions} focusPath={sel.path} onClose={() => setSel(null)} onLive={onLive} />
          ) : null
        ) : null}
      </SheetContent>
    </Sheet>
  )

  return (
    <Page fluid className="gap-5 pb-16">
      <div className="flex flex-col gap-4">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Link href="/app/agent-lab/automations" className="flex items-center gap-1 hover:text-foreground"><ArrowLeft className="size-3.5" />Automations</Link>
          {au.kind === 'drip' && <span>· Drip sequence</span>}
        </nav>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <NameField value={au.name} onSave={(name) => call('', 'PATCH', { name }).then(() => undefined)} />
              <StatusPill status={au.status} />
              {au.dirty && !neverPublished && <span className="inline-flex h-5 items-center rounded bg-accent px-1.5 text-[11px] font-semibold text-accent-foreground">Unpublished changes</span>}
            </div>
            <p className="mt-2 line-clamp-2 max-w-3xl text-[15px] text-muted-foreground">{displaySummary(liveSummary ?? g.data.summary)}</p>
            <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-muted-foreground tabular-nums">
              <span>{headStats ? `${headStats.runs.toLocaleString()} runs` : '— runs'}</span>
              <span>{headStats ? `${headStats.active} in progress` : '— in progress'}</span>
              {(headStats?.failed ?? 0) > 0 && <span className="text-destructive">{headStats.failed} failed</span>}
              <span>Last run {headStats ? ago(headStats.last_run_at) : '—'}</span>
              {au.created_by === 'agent' && <span>Built by your agent</span>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => ask({ title: 'Your agent', context: askCtx('Whole automation.'), prompt: undefined })} className="max-md:h-11"><Sparkles className="size-4 text-primary" />Ask agent</Button>
            <Button variant="outline" onClick={() => void runTest()} disabled={testing} className="max-md:h-11">{testing ? <Loader2 className="size-4 animate-spin" /> : <FlaskConical className="size-4" />}Test</Button>
            <Button variant="outline" size="icon" aria-label="Settings" onClick={() => { panel.close(); setSel({ kind: 'settings' }) }} className="max-md:size-11"><Settings2 className="size-4" /></Button>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="More" className="max-md:size-11" />}><MoreHorizontal className="size-4" /></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {!!tpl?.slots?.length && <DropdownMenuItem onClick={() => { setTab('flow'); setSlotsOpen(true) }}><LayoutTemplate className="size-4" />Template choices</DropdownMenuItem>}
                <DropdownMenuItem onClick={() => void call('duplicate').then((r) => { const n = (r as unknown as { automation?: Automation }).automation; if (n) window.location.href = `/app/agent-lab/automations/${n.id}` })}><Copy className="size-4" />Duplicate</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setArchiveOpen(true)}><Archive className="size-4" />Archive</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {au.dirty && !neverPublished && (
              <>
                <Button variant="ghost" onClick={() => setDiscardOpen(true)} className="max-md:h-11" data-testid="discard-draft"><Undo2 className="size-4" />Discard</Button>
                <Button onClick={() => setPublishOpen(true)} className="max-md:h-11"><Rocket className="size-4" />Review and publish</Button>
              </>
            )}
            {neverPublished && au.status !== 'archived' && (
              <Button variant="ghost" onClick={() => { setArchiveAsDiscard(true); setArchiveOpen(true) }} className="max-md:h-11" data-testid="discard-draft"><Undo2 className="size-4" />Discard draft</Button>
            )}
            {(!au.dirty || neverPublished) && (
              <Button onClick={() => void toggleLive()} variant={live ? 'outline' : 'default'} className="max-md:h-11">
                {live ? <Pause className="size-4" /> : <Play className="size-4" />}
                {live ? 'Pause' : neverPublished ? 'Publish and turn on' : au.status === 'paused' ? 'Resume' : 'Turn on'}
              </Button>
            )}
          </div>
        </div>
        <div role="tablist" className="flex items-center gap-1 border-b border-border">
          {(['flow', 'runs'] as const).map((t) => (
            <Button variant="custom" key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cn('-mb-px border-b-2 px-3 py-2.5 text-sm font-medium transition-colors max-md:min-h-11', tab === t ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
              {t === 'flow' ? 'Flow' : 'Runs'}
            </Button>
          ))}
        </div>
      </div>

      {shownIssues.length > 0 && tab === 'flow' && (
        <div className="flex flex-col gap-1 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning-foreground">
          {shownIssues.slice(0, 3).map((i, k) => (
            <Button variant="custom" key={k} type="button" onClick={() => i.step_id && graphActions.selectNode(i.step_id)} className="text-left hover:underline">{i.message}</Button>
          ))}
          {shownIssues.length > 3 && <span className="text-meta">and {shownIssues.length - 3} more</span>}
        </div>
      )}

      {view && tab === 'flow' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-accent/50 px-4 py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="font-medium">{view.mode === 'test' ? 'Test run on a sample record' : `Viewing a run${view.run.version > 0 ? ` on version ${view.run.version}` : ''}`}</span>
            <StatusPill status={view.run.status} />
            <span className="text-muted-foreground">{view.mode === 'test' ? 'Nothing was sent. Click any step to see what went in and out.' : 'Click any step to see its data.'}</span>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setView(null)} className="max-md:h-11"><X className="size-3.5" />{view.mode === 'test' ? 'Clear test' : 'Back to the editor'}</Button>
        </div>
      )}

      {view && tab === 'flow' && view.run.status === 'waiting' && <ApprovalBar run={view.run} onDone={() => setView(null)} />}

      {showSlotCard && tpl && (
        <SlotCard
          template={tpl}
          initial={au.slot_choices ?? {}}
          pending={!!au.slots_pending}
          onApply={async (choices) => { await call('slots', 'POST', { slots: choices }); setSlotsOpen(false); toast.success('Choices saved — the flow below is updated.') }}
          onDismiss={() => setSlotsOpen(false)}
        />
      )}

      {tab === 'flow' ? (
        <div className="flex items-start gap-3">
          {!showReplay && (
            <Palette
              cat={cat}
              onAdd={(t) => void addStepType(t)}
              onPickTrigger={pickTriggerType}
              onOpenApps={() => add(steps.length ? { after: steps[steps.length - 1].id } : { first: true })}
              onDragItem={setDragItem}
            />
          )}
          <div
            className="relative min-w-0 flex-1"
            onDragOver={(e) => {
              if (!dragItem) return
              e.preventDefault()
              if (dragItem.kind === 'trigger') {
                // A dragged Start lands on the trigger itself, wherever it drops.
                setDropAfter('trigger')
                return
              }
              // Highlight the step the drop would land after: the nearest
              // node whose middle is at or above the pointer.
              let best: string | null = null
              let bestDy = Infinity
              e.currentTarget.querySelectorAll('[data-testid^="node-"]').forEach((el) => {
                const r = el.getBoundingClientRect()
                const dy = e.clientY - (r.top + r.height / 2)
                if (dy >= -12 && dy < bestDy) { bestDy = dy; best = el.getAttribute('data-testid')!.slice(5) }
              })
              setDropAfter(best)
            }}
            onDragLeave={() => setDropAfter(null)}
            onDrop={(e) => {
              e.preventDefault()
              if (dragItem?.kind === 'trigger') pickTriggerType(dragItem.type)
              else if (dragItem) void addStepType(dragItem.type, dropAfter === 'trigger' ? { first: true } : dropAfter ? { after: dropAfter } : undefined)
              setDragItem(null)
              setDropAfter(null)
            }}
          >
            <FlowCanvas
              graph={graph}
              stats={showReplay ? undefined : stats}
              runInfo={view ? runInfo : undefined}
              nextRunAt={au.stats?.next_run_at}
              aiChip={aiChip}
              issues={showReplay ? [] : shownIssues}
              states={states}
              selected={dropAfter ?? (sel?.kind === 'step' ? sel.id : sel?.kind === 'trigger' ? 'trigger' : null)}
              readonly={!!showReplay}
              actions={{ ...graphActions, testRun: () => void runTest() }}
              className="h-[calc(100vh-18rem)] min-h-[34rem] max-lg:h-[calc(100dvh-16rem)] max-lg:min-h-[28rem]"
            />
            {steps.length === 0 && !showReplay && (
              <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4">
                <div className="pointer-events-auto w-full max-w-sm rounded-2xl border-2 border-dashed border-primary/40 bg-card/95 p-6 text-center shadow-sm">
                  <span className="mx-auto grid size-14 place-items-center rounded-full bg-primary/10 text-primary"><Workflow className="size-7" /></span>
                  <p className="mt-3 text-base font-semibold">Build your flow</p>
                  <p className="mx-auto mt-1 max-w-xs text-[13px] leading-relaxed text-muted-foreground">
                    Your start is at the top. Add what happens next — pick from the library on the left, or tap below and choose. Everything you add appears here, in order.
                  </p>
                  <div className="mt-4 flex flex-col items-center gap-1">
                    <Button onClick={() => add({ first: true })} className="max-md:h-11"><Plus className="size-4" />Add your first step</Button>
                    <Button variant="custom" type="button" onClick={() => setPicker({ mode: 'trigger' })} className="px-2 py-1.5 text-[13px] font-medium text-primary hover:underline max-md:min-h-11">
                      Change what starts this
                    </Button>
                  </div>
                </div>
              </div>
            )}
            {!showReplay && (
              <Button variant="custom"
                type="button"
                onClick={() => add(sel?.kind === 'step' ? { after: sel.id } : steps.length ? { after: steps[steps.length - 1].id } : { first: true })}
                className="absolute bottom-4 left-1/2 z-10 flex h-11 -translate-x-1/2 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium whitespace-nowrap text-primary-foreground shadow-lg transition-transform hover:scale-[1.03] lg:hidden"
              >
                <Plus className="size-4" />Add a step
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="relative">
          <RunsTable automationId={id} onOpen={(r) => setDrawer(r.id)} compact />
        </div>
      )}

      {sidePanel}
      <ConfirmDialog
        open={archiveOpen}
        title={archiveAsDiscard ? `Discard the draft “${au.name}”?` : `Archive “${au.name}”?`}
        description={archiveAsDiscard
          ? 'This draft was never published, so there is no earlier version to go back to. Discarding moves it to the Archived view on the Automations page, where you can restore it. Nothing is deleted.'
          : 'It stops running and leaves your list. You can bring it back any time from the Archived view on the Automations page — archiving never deletes it.'}
        confirmLabel={archiveAsDiscard ? 'Discard draft' : 'Archive'}
        destructive
        busy={archiving}
        onClose={() => { setArchiveOpen(false); setArchiveAsDiscard(false) }}
        onConfirm={() => {
          setArchiving(true)
          void call('archive').then(() => { window.location.href = '/app/agent-lab/automations' }).catch(() => setArchiving(false))
        }}
      />
      <Picker
        open={!!picker}
        onOpenChange={(o) => !o && setPicker(null)}
        mode={picker?.mode ?? 'step'}
        cat={cat}
        onPick={(p) => void onPick(p)}
        onAsk={(q) => ask({ title: 'Your agent', context: askCtx('Adding a step.'), prompt: q ? `Add a step that does this: ${q}` : 'Add a step that ' })}
      />
      <PublishDialog open={publishOpen} onOpenChange={setPublishOpen} id={id} version={au.published_version || au.version || 0} onPublish={async (note) => { await call('publish', 'POST', { note }); toast.success('Published.') }} />
      <RunDrawer runId={drawer} onClose={() => setDrawer(null)} onShowOnGraph={(r) => { setDrawer(null); setTab('flow'); setView({ run: r, mode: 'replay' }); auto<{ run: Run }>(`runs/${r.id}`).then((d) => setView({ run: d.run, mode: 'replay' })).catch(() => undefined) }} />
      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard your unpublished changes?</AlertDialogTitle>
            <AlertDialogDescription>The draft goes back to the published version {au.version}. The published version keeps running as it is.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep my changes</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setDiscardOpen(false); setSel(null); void call('discard').then(() => toast.success('Draft changes discarded.')).catch(() => {}) }}>Discard changes</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this step?</AlertDialogTitle>
            <AlertDialogDescription>{findStep(confirm ?? '')?.config?.paths ? 'Everything inside it goes too. ' : ''}This changes the draft only. You can discard draft changes before publishing.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => { const c = confirm; setConfirm(null); setSel(null); if (c) void call(`nodes/${c}/remove`, 'POST', {}) }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  )
}

function NameField({ value, onSave }: { value: string; onSave: (v: string) => Promise<void> }) {
  const [v, setV] = useState(value)
  const save = useSaveStatus()
  useEffect(() => setV(value), [value])
  return (
    <span className="inline-flex items-center gap-2">
      <Input
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => {
          if (v.trim() && v !== value) void save.run(() => onSave(v.trim()))
        }}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        aria-label="Automation name"
        className="min-w-24 max-w-full rounded-md bg-transparent px-1 py-0.5 text-lg font-normal md:text-2xl md:font-light tracking-[-0.02em] outline-none transition-shadow field-sizing-content hover:bg-muted/50 focus:bg-background focus:shadow-glow sm:text-[1.9rem]"
      />
      <SaveIndicator status={save.status} />
    </span>
  )
}
