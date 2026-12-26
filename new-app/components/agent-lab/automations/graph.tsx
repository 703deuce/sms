'use client'

import '@xyflow/react/dist/style.css'
import dagre from '@dagrejs/dagre'
import {
  BaseEdge, Background, BackgroundVariant, Controls, EdgeLabelRenderer, getSmoothStepPath, Handle, Position, ReactFlow, ReactFlowProvider, useReactFlow, useUpdateNodeInternals,
  type Edge, type EdgeProps, type Node, type NodeProps,
} from '@xyflow/react'
import { Component, createContext, memo, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowRight, GitFork, Maximize, Pencil, Play, Plus, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import { plainError } from '@/lib/plain-error'
import type { GEdge, GNode, GraphData, Issue } from './types'
import { KIND_CHIP, STEP_ICON, stepFace, stepKind, stepLabel, triggerFace, triggerIcon, when } from './ui'
import { Button } from '@/components/ui/button'

export type InsertSpec = { after?: string; first?: boolean; into?: { node: string; path: number | 'else' | 'fallback' } }
export type NodeStat = { reached?: number; failed?: number }
export type NodeRun = { status: string; error?: string | null; duration_ms?: number }

type Actions = {
  add: (spec: InsertSpec, where: string) => void
  askNode: (n: GNode) => void
  askEdge: (info: { source: string; target: string; label: string }) => void
  selectNode: (id: string) => void
  selectPath: (container: string, path: number | 'else' | 'fallback') => void
  /** Whole-flow test run on a sample record (the trigger node's Run affordance). */
  testRun?: () => void
  readonly: boolean
}
const Ctx = createContext<Actions | null>(null)
const useActions = () => useContext(Ctx) as Actions

const W = 304
const H_STEP = 192
const H_STAT = 232
const SLOT = 32

type StepData = { node: GNode; stat?: NodeStat; run?: NodeRun; nextRunAt?: string | null; aiChip?: string; issues: Issue[]; state?: string; selected: boolean; trigger?: boolean }

const RUN_WORD: Record<string, string> = { ok: 'Done', completed: 'Done', sent: 'Sent', dry_run: 'Test send', failed: 'Failed', skipped: 'Skipped', filtered: 'Filtered', waiting: 'Waiting', running: 'Running', active: 'Running', stopped: 'Stopped' }
function runTone(status: string): string {
  if (status === 'failed') return 'bg-destructive/10 text-destructive'
  if (['ok', 'completed', 'sent', 'dry_run'].includes(status)) return 'bg-success/10 text-success'
  if (['waiting', 'running', 'active', 'stopped'].includes(status)) return 'bg-warning/15 text-warning-foreground'
  return 'bg-muted text-muted-foreground'
}
function fmtDur(ms: number): string {
  if (ms < 1000) return `${ms}ms`
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`
  return `${Math.round(ms / 60000)}m`
}
type SlotData = { spec: InsertSpec; where: string }
type EdgeData = { label: string; kind: string; insert: InsertSpec | null; path?: { container: string; path: number | 'else' | 'fallback' } | null; on: boolean; source: string; target: string }

const STATE_RING: Record<string, string> = {
  sent: 'border-success ring-2 ring-success/20', ok: 'border-success ring-2 ring-success/20', completed: 'border-success ring-2 ring-success/20', dry_run: 'border-success ring-2 ring-success/20',
  failed: 'border-destructive ring-2 ring-destructive/20', waiting: 'border-warning ring-2 ring-warning/25', running: 'border-primary ring-2 ring-primary/25 animate-pulse', active: 'border-primary ring-2 ring-primary/25 animate-pulse',
  skipped: 'border-dashed opacity-70', filtered: 'border-dashed opacity-70', stopped: 'border-warning ring-2 ring-warning/25',
}

const StepNode = memo(function StepNode({ data }: NodeProps<Node<StepData>>) {
  const a = useActions()
  const { node, stat, run, nextRunAt, aiChip, issues, state, selected, trigger } = data
  const err = issues.find((i) => i.level === 'error')
  const warn = issues[0]
  // The label is a short summary; an agent/AI prompt or a note can be long, so the full text is one click away (not cut off).
  const cfg = ((node as unknown as { config?: Record<string, unknown> }).config ?? {}) as Record<string, any>
  const fullRaw =
    node.type === 'agent' || node.type === 'ai' ? cfg.prompt
    : node.type === 'note' ? cfg.body
    : node.type === 'sms' ? cfg.body
    : node.type === 'email' ? [cfg.subject, cfg.body].filter(Boolean).join(' — ')
    : node.type === 'notify' ? cfg.message
    : node.type === 'task' ? cfg.title
    : node.type === 'end' ? cfg.reason
    : undefined
  const full = typeof fullRaw === 'string' && fullRaw.trim().length > 50 ? fullRaw : null
  // The face: the node's own configuration in plain words (message preview, wait
  // timing, branch names, app + action), computed from the config itself.
  const face = trigger ? { preview: triggerFace(cfg) } : stepFace(node.type, cfg)
  const faceChips = trigger ? [] : stepFace(node.type, cfg).chips
  const modelChip = node.type === 'ai' ? (aiChip ?? 'Ember') : node.type === 'agent' ? 'Your agent · Ember' : null
  // The node's icon wears its kind's shape (circle start, hexagon logic,
  // soft circle timing, rounded square action) — the same shapes the library
  // tiles use, so the canvas reads like the palette it was built from.
  const Icon = trigger ? triggerIcon(typeof cfg.type === 'string' ? cfg.type : '') : (STEP_ICON[node.type] ?? STEP_ICON.trigger)
  // "Not configured" is a state the node itself must say out loud (the
  // SlickText pattern): no summary, no chips, and nothing set in the config.
  // Containers show their exits instead; End needs nothing.
  const hasValue = (v: unknown): boolean =>
    typeof v === 'string' ? v.trim().length > 0
    : typeof v === 'number' ? true
    : typeof v === 'boolean' ? v
    : Array.isArray(v) ? v.length > 0
    : v != null && typeof v === 'object' ? Object.keys(v as object).length > 0
    : false
  const notConfigured = !trigger && node.type !== 'end' && !node.container && !face.preview && faceChips.length === 0 && !full && !Object.values(cfg).some(hasValue)
  // A branch's split is drawn ON the node: each exit is a labelled row that
  // selects that path, not structure you have to guess from the edges.
  const exits = node.container ? pathLabels(node) : []
  return (
    <div
      onClick={() => a.selectNode(node.id)}
      className={cn(
        'group relative cursor-pointer rounded-xl border bg-card p-3 text-left shadow-xs transition-all duration-300 ease-(--ease-out-soft) hover:border-primary/40 hover:shadow-sm',
        selected ? 'border-primary shadow-glow' : 'border-border',
        state && STATE_RING[state],
        !node.enabled && 'opacity-60',
      )}
      style={{ width: W }}
      data-testid={`node-${node.id}`}
    >
      <Handle id="t" type="target" position={Position.Top} className="!size-1 !border-0 !bg-transparent" />
      <Handle id="r-in" type="target" position={Position.Right} className="!size-1 !border-0 !bg-transparent" />
      <Handle id="r-out" type="source" position={Position.Right} className="!size-1 !border-0 !bg-transparent" />
      <div className="flex items-start gap-2.5">
        <span className={cn('grid size-10 shrink-0 place-items-center', trigger ? KIND_CHIP.start : KIND_CHIP[stepKind(node.type)])}>
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            {trigger ? 'Starts when' : stepLabel(node.type)}
            {!node.enabled && <span className="rounded bg-muted px-1 normal-case">Off</span>}
            {node.on_error === 'continue' && <span className="rounded bg-muted px-1 normal-case">Keeps going on error</span>}
          </p>
          <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug font-medium" title={full ?? node.label}>{node.label}</p>
          {face.preview && <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-muted-foreground">{face.preview}</p>}
          {notConfigured && (
            <p className="mt-1 flex items-center gap-1 text-[12px] font-medium text-warning-foreground">
              <AlertTriangle className="size-3.5 shrink-0" />Not configured — tap to set it up
            </p>
          )}
          {(faceChips.length > 0 || modelChip) && (
            <p className="mt-1.5 flex flex-wrap gap-1">
              {faceChips.slice(0, 3).map((c) => <span key={c} className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">{c}</span>)}
              {faceChips.length > 3 && (
                <span className="nodrag inline-flex" onClick={(e) => e.stopPropagation()}>
                  <details className="relative">
                    <summary className="cursor-pointer list-none rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-primary">+{faceChips.length - 3} more</summary>
                    <span className="mt-1 flex max-w-56 flex-wrap gap-1">{faceChips.slice(3).map((c) => <span key={c} className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">{c}</span>)}</span>
                  </details>
                </span>
              )}
              {modelChip && <span className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary"><Sparkles className="size-3" />{modelChip}</span>}
            </p>
          )}
          {full ? (
            <details className="nodrag mt-1 text-[12px] leading-snug text-muted-foreground" onClick={(e) => e.stopPropagation()}>
              <summary className="cursor-pointer text-primary">{node.type === 'note' ? 'Show full note' : node.type === 'sms' || node.type === 'email' ? 'Show full message' : 'Show full prompt'}</summary>
              <p className="mt-1 whitespace-pre-wrap break-words">{full}</p>
            </details>
          ) : null}
        </div>
        {(err || warn) && <AlertTriangle className={cn('size-4 shrink-0', err ? 'text-destructive' : 'text-warning')} aria-label={(err ?? warn)?.message} />}
        {!a.readonly && <Pencil className="size-4 shrink-0 text-muted-foreground/60 transition-opacity duration-300 group-hover:text-primary md:size-3.5 md:opacity-0 md:group-hover:opacity-100" aria-label="Tap to edit this step" />}
      </div>
      {exits.length > 0 && (
        <div className="mt-2.5 border-t border-border">
          {exits.slice(0, 3).map((p) => (
            <Button variant="custom"
              key={String(p.path)}
              type="button"
              onClick={(e) => { e.stopPropagation(); if (!a.readonly) a.selectPath(node.id, p.path) }}
              className="nodrag flex w-full items-center gap-1.5 border-b border-border/60 py-1.5 text-left text-[12px] last:border-b-0"
            >
              <GitFork className="size-3.5 shrink-0 text-warning-foreground" />
              <span className="min-w-0 flex-1 truncate font-medium">{p.label}</span>
              <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
            </Button>
          ))}
          {exits.length > 3 && <p className="py-1 text-[11.5px] text-muted-foreground">+{exits.length - 3} more paths — tap the step to see them all</p>}
        </div>
      )}
      {run ? (
        <div className="mt-2.5 border-t border-border pt-2">
          <p className="flex items-center gap-2 text-meta">
            <span className={cn('rounded px-1.5 py-0.5 text-[11px] font-semibold', runTone(run.status))}>{RUN_WORD[run.status] ?? run.status}</span>
            {run.duration_ms != null && <span className="text-muted-foreground tabular-nums">{fmtDur(run.duration_ms)}</span>}
            {run.status === 'failed' && !run.error && <span className="text-destructive">Open the step to see why</span>}
          </p>
          {run.error && (() => { const pe = plainError(run.error); return (
            <div className="nodrag mt-1.5 rounded-md bg-destructive/10 px-2 py-1 text-[11.5px] leading-snug text-destructive" onClick={(e) => e.stopPropagation()}>
              <p>{pe.message}</p>
              <details className="mt-0.5">
                <summary className="cursor-pointer font-medium text-primary">Show error</summary>
                <p className="mt-1 break-words whitespace-pre-wrap">{pe.detail ?? run.error}</p>
              </details>
            </div>
          ) })()}
        </div>
      ) : stat && (stat.reached ?? 0) > 0 ? (
        <div className="mt-2.5 flex items-center gap-3 border-t border-border pt-2 text-meta text-muted-foreground tabular-nums">
          <span>{stat.reached?.toLocaleString()} reached</span>
          {(stat.failed ?? 0) > 0 && <span className="text-destructive">{stat.failed} failed</span>}
        </div>
      ) : null}
      {trigger && (nextRunAt || (!a.readonly && a.testRun)) && (
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2">
          {nextRunAt ? <span className="text-meta text-muted-foreground">Next run {when(nextRunAt)}</span> : <span />}
          {!a.readonly && a.testRun && (
            <Button variant="custom"
              type="button"
              onClick={(e) => { e.stopPropagation(); a.testRun?.() }}
              className="nodrag flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary max-md:min-h-11 max-md:px-3"
              aria-label="Run a test of this automation"
            >
              <Play className="size-3" />Test run
            </Button>
          )}
        </div>
      )}
      {!a.readonly && (
        <Button variant="custom"
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            a.askNode(node)
          }}
          className="nodrag absolute -top-3 -right-2 flex h-6 items-center gap-1 rounded-full border border-border bg-card px-2 text-[11px] font-medium text-muted-foreground shadow-xs transition-all duration-300 hover:text-primary focus-visible:opacity-100 max-md:min-h-8 max-md:px-2.5 md:opacity-0 md:group-hover:opacity-100"
          aria-label="Ask the agent about this step"
        >
          <Sparkles className="size-3" />
          Ask agent
        </Button>
      )}
      <Handle id="b" type="source" position={Position.Bottom} className="!size-1 !border-0 !bg-transparent" />
    </div>
  )
})

const SlotNode = memo(function SlotNode({ data }: NodeProps<Node<SlotData>>) {
  const a = useActions()
  return (
    <div style={{ width: SLOT, height: SLOT }}>
      <Handle id="t" type="target" position={Position.Top} className="!size-1 !border-0 !bg-transparent" />
      {!a.readonly && (
        <Button variant="custom"
          type="button"
          onClick={() => a.add(data.spec, data.where)}
          aria-label="Add a step here"
          className="nodrag grid size-8 place-items-center rounded-full border border-dashed border-primary/50 bg-card text-primary transition-all duration-300 hover:border-solid hover:bg-primary hover:text-primary-foreground max-md:size-11"
        >
          <Plus className="size-4" />
        </Button>
      )}
    </div>
  )
})

const AddEdge = memo(function AddEdge({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, id }: EdgeProps<Edge<EdgeData>>) {
  const a = useActions()
  const d = data as EdgeData
  const loop = d.kind === 'loop'
  const [path, mx, my] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 16, offset: loop ? 40 : 20 })
  const labelled = !!d.label && d.kind !== 'next'
  const stroke = d.on ? 'var(--color-primary)' : 'var(--color-muted-foreground)'
  const midX = loop ? Math.max(sourceX, targetX) + 40 : mx
  const midY = my
  const labelAtTarget = d.kind !== 'next' && !loop
  return (
    <>
      <BaseEdge id={id} path={path} style={{ stroke, strokeWidth: d.on ? 2 : 1.25, opacity: d.on ? 1 : 0.45, strokeDasharray: loop || d.kind === 'fallback' ? '5 4' : undefined }} />
      <EdgeLabelRenderer>
        {(labelled || (loop && d.label)) && (
          <Button variant="custom"
            type="button"
            onClick={() => d.path && a.selectPath(d.path.container, d.path.path)}
            style={{ transform: `translate(-50%,-50%) translate(${loop ? midX : labelAtTarget ? targetX : sourceX}px,${loop ? midY : labelAtTarget ? targetY - 26 : sourceY + 26}px)` }}
            className={cn(
              'nodrag nopan pointer-events-auto absolute max-w-44 truncate rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-medium shadow-xs transition-colors',
              d.path && !a.readonly ? 'cursor-pointer text-foreground hover:border-primary/40 hover:text-primary' : 'cursor-default text-muted-foreground',
              d.kind === 'fallback' && 'text-warning-foreground',
            )}
          >
            {d.label}
          </Button>
        )}
        {!a.readonly && d.insert && !loop && (
          <div
            style={{ transform: `translate(-50%,-50%) translate(${mx}px,${labelled ? my + 14 : my}px)` }}
            className="nodrag nopan pointer-events-auto absolute flex items-center gap-1"
          >
            <Button variant="custom"
              type="button"
              onClick={() => a.add(d.insert as InsertSpec, d.label ? `${d.label}` : '')}
              aria-label="Add a step here"
              title="Add a step here"
              className="grid size-6 place-items-center rounded-full border border-primary/40 bg-card text-primary shadow-xs transition-colors hover:border-primary hover:bg-primary hover:text-primary-foreground max-md:size-11"
            >
              <Plus className="size-3.5" />
            </Button>
            <Button variant="custom"
              type="button"
              onClick={() => a.askEdge({ source: d.source, target: d.target, label: d.label })}
              aria-label="Ask the agent about this connection"
              className="grid size-6 place-items-center rounded-full border border-border bg-card text-muted-foreground shadow-xs transition-colors hover:text-primary max-md:size-9"
            >
              <Sparkles className="size-3" />
            </Button>
          </div>
        )}
      </EdgeLabelRenderer>
    </>
  )
})

const nodeTypes = { step: StepNode, slot: SlotNode }
const edgeTypes = { add: AddEdge }

function pathLabels(n: GNode): { label: string; path: number | 'else' }[] {
  const out: { label: string; path: number | 'else' }[] = []
  const paths = (n.config?.paths ?? []) as { name?: string; weight?: number }[]
  if (n.type === 'loop') return [{ label: 'For each item', path: 0 }]
  if (n.type === 'goal') return paths.length ? [{ label: paths[0].name ?? 'When the goal happens', path: 0 }] : []
  if (n.type === 'approve') {
    const names = ['Approved', 'Rejected']
    paths.forEach((p, i) => out.push({ label: p.name ?? names[i] ?? `Outcome ${i + 1}`, path: i }))
    return out
  }
  paths.forEach((p, i) => out.push({ label: n.type === 'split' && typeof p.weight === 'number' ? `${p.name ?? 'Path'} (${p.weight}%)` : p.name ?? 'Path', path: i }))
  if (n.type === 'branch') out.push({ label: 'Otherwise', path: 'else' })
  return out
}

/** Turn the service's nodes and edges into React Flow items, adding "+" slots for empty paths and open ends, then lay them out with dagre. */
export function buildFlow(g: GraphData, opts: { stats?: Record<string, NodeStat>; runInfo?: Record<string, NodeRun>; nextRunAt?: string | null; aiChip?: string; issues?: Issue[]; states?: Record<string, string>; selected?: string | null }) {
  const byId = new Map(g.nodes.map((n) => [n.id, n]))
  const out = new Map<string, GEdge[]>()
  for (const e of g.edges) out.set(e.source, [...(out.get(e.source) ?? []), e])
  const nodes: Node[] = []
  const edges: Edge[] = []
  const heights = new Map<string, number>()
  const on = (id: string) => !!opts.states?.[id] && !['skipped', 'filtered'].includes(opts.states[id] as string)

  for (const n of g.nodes) {
    const stat = opts.stats?.[n.id]
    const run = opts.runInfo?.[n.id]
    let h = run || (stat && (stat.reached ?? 0) > 0) ? H_STAT : H_STEP
    if (n.container) {
      // Room for the exit rows drawn on the node itself.
      const ex = pathLabels(n).length
      if (ex > 0) h += 12 + Math.min(ex, 3) * 26 + (ex > 3 ? 18 : 0)
    }
    heights.set(n.id, h)
    nodes.push({
      id: n.id, type: 'step', position: { x: 0, y: 0 }, draggable: false,
      // initialWidth/initialHeight are the same estimates dagre lays out
      // with, stamped on the node as its pre-measurement dimensions. They
      // matter because React Flow re-adopts any node whose object identity
      // changed and resets its measured size in the process — and a node
      // with no dimensions at all renders visibility:hidden until the
      // ResizeObserver measures it again. With the estimates stamped on,
      // a re-adopted node still counts as dimensioned and stays on screen
      // while it re-measures. (The reconcile in FlowCanvas keeps unchanged
      // nodes from being re-adopted at all; this is the safety net for the
      // ones that did change.)
      initialWidth: W, initialHeight: h,
      // `measured` (same estimates) does a second, distinct job: on
      // re-adoption the library rebuilds the node's internals and computes
      // its handle bounds via parseHandles, which returns the PREVIOUS
      // internal node's bounds verbatim when the user node carries
      // `measured` — and undefined when it doesn't. Without this stamp, an
      // edited node's handle bounds were wiped and its in/out edges
      // stopped rendering (getEdgePosition returns null for a node with
      // no handle bounds) until a ResizeObserver delivery re-measured the
      // node — a delivery that is only guaranteed on mount or on an
      // actual size change, so a small edit that didn't change the node's
      // height stranded its edges until a full page reload. With the
      // stamp, the real previous bounds ride through every re-adoption
      // and the edges never lose their anchors; if the edit did change
      // the node's height, the guaranteed size-change delivery refreshes
      // the bounds to exact within a frame or two.
      measured: { width: W, height: h },
      data: { node: n, stat, run, nextRunAt: n.type === 'trigger' ? opts.nextRunAt : undefined, aiChip: opts.aiChip, issues: (opts.issues ?? []).filter((i) => i.step_id === n.id), state: opts.states?.[n.id], selected: opts.selected === n.id, trigger: n.type === 'trigger' } satisfies StepData,
    })
  }

  const insertFor = (e: GEdge): { insert: InsertSpec | null; path: EdgeData['path'] } => {
    const src = byId.get(e.source)
    if (!src) return { insert: null, path: null }
    if (e.kind === 'loop') return { insert: null, path: null }
    if (e.kind === 'fallback') return { insert: { first: true, into: { node: e.source, path: 'fallback' } }, path: null }
    if (e.kind === 'branch' || e.kind === 'else') {
      const pl = pathLabels(src).find((p) => p.label === e.label && (e.kind === 'else' ? p.path === 'else' : p.path !== 'else'))
      if (!pl) return { insert: null, path: null }
      return { insert: { first: true, into: { node: e.source, path: pl.path } }, path: { container: e.source, path: pl.path } }
    }
    if (e.source === 'trigger') return { insert: { first: true }, path: null }
    return { insert: { after: e.source }, path: null }
  }
  for (const e of g.edges) {
    const { insert, path } = insertFor(e)
    const loop = e.kind === 'loop'
    edges.push({
      id: e.id, source: e.source, target: e.target, type: 'add', sourceHandle: loop ? 'r-out' : 'b', targetHandle: loop ? 'r-in' : 't',
      data: { label: e.label ?? '', kind: e.kind ?? 'next', insert, path, on: on(e.source) && on(e.target), source: e.source, target: e.target } satisfies EdgeData,
    })
  }

  // open ends and empty paths get a "+" slot
  const addSlot = (id: string, from: string, label: string, kind: string, spec: InsertSpec, where: string) => {
    heights.set(id, SLOT)
    nodes.push({ id, type: 'slot', position: { x: 0, y: 0 }, draggable: false, initialWidth: SLOT, initialHeight: SLOT, measured: { width: SLOT, height: SLOT }, data: { spec, where } satisfies SlotData })
    edges.push({ id: `${id}-e`, source: from, target: id, type: 'add', sourceHandle: 'b', targetHandle: 't', data: { label, kind: kind === 'next' ? 'next' : kind, insert: null, path: null, on: false, source: from, target: id } satisfies EdgeData })
  }
  for (const n of g.nodes) {
    const oe = out.get(n.id) ?? []
    if (n.type === 'end') continue
    if (n.container) {
      for (const pl of pathLabels(n)) {
        const hasChild = oe.some((e) => e.label === pl.label && byId.get(e.target)?.parent === n.id && (e.kind === 'branch' || e.kind === 'else'))
        const rejoins = oe.some((e) => e.label === pl.label && (e.kind === 'branch' || e.kind === 'else') && byId.get(e.target)?.parent !== n.id)
        if (!hasChild && !rejoins) addSlot(`slot:${n.id}:${pl.path}`, n.id, pl.label, pl.path === 'else' ? 'else' : 'branch', { into: { node: n.id, path: pl.path } }, pl.label)
      }
      if (n.type === 'loop' && !oe.some((e) => e.kind === 'next')) addSlot(`slot:${n.id}:after`, n.id, 'When done', 'next', { after: n.id }, 'When done')
      continue
    }
    if (!oe.some((e) => e.kind === 'next')) addSlot(`slot:${n.id}:after`, n.id, '', 'next', n.id === 'trigger' ? { first: true } : { after: n.id }, '')
  }

  const gr = new dagre.graphlib.Graph()
  gr.setGraph({ rankdir: 'TB', nodesep: 56, ranksep: 68, marginx: 24, marginy: 24 })
  gr.setDefaultEdgeLabel(() => ({}))
  for (const n of nodes) gr.setNode(n.id, { width: n.type === 'slot' ? SLOT : W, height: heights.get(n.id) ?? H_STEP })
  for (const e of edges) if ((e.data as EdgeData).kind !== 'loop') gr.setEdge(e.source, e.target)
  dagre.layout(gr)
  let fallbackY = 24
  for (const n of nodes) {
    const p = gr.node(n.id)
    const w = n.type === 'slot' ? SLOT : W
    const h = heights.get(n.id) ?? H_STEP
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      n.position = { x: p.x - w / 2, y: p.y - h / 2 }
    } else {
      // A node dagre could not place (a transient graph with a dangling edge
      // or an id clash) must not poison every position with NaN and blank
      // the whole canvas: stack it at the top and let the rest draw.
      n.position = { x: 24, y: fallbackY }
      fallbackY += h + 40
    }
  }
  return { nodes, edges }
}

/**
 * Deterministically re-measure the nodes a rebuild re-minted, once the new
 * graph has painted. Round 7: the `measured` stamps buildFlow puts on user
 * nodes only let React Flow's adoption CARRY OVER handle bounds that a real
 * measurement already created — the carry preserves, it cannot create. The
 * only thing that creates bounds is the store's updateNodeInternals, which
 * the shipped canvas reached solely through the shared ResizeObserver:
 * fine while a node changes size, but a small height-preserving edit
 * changes no size, so if the node's initial measurement had not landed
 * when the edit burst started (first edit after page load), every
 * adoption in the burst faithfully carried `undefined` and the node's
 * edges stayed out of the DOM until a full page reload re-mounted and
 * re-measured. This component closes that hole at the root: after every
 * rebuild, the library's own updateNodeInternals is called for exactly
 * the re-minted nodes. The hook defers the store call into a
 * requestAnimationFrame, so the DOM it measures is the painted one. It
 * cannot loop: the call writes only to React Flow's internal node store,
 * never to the props FlowCanvas rebuilds from, so it triggers no new
 * rebuild; and it is cheap — typically the one node that changed.
 */
function Remeasure({ flow, ids }: { flow: { nodes: Node[] }; ids: string[] }) {
  const updateNodeInternals = useUpdateNodeInternals()
  const update = useRef(updateNodeInternals)
  update.current = updateNodeInternals
  useEffect(() => {
    if (!ids.length) return
    update.current(ids)
  }, [flow, ids])
  return null
}

/** Fit the flow to the canvas, but never shrink a tall flow below readable size: it opens at the top instead. */
function Fit({ sig, size, tick }: { sig: string; size: string; tick: number }) {
  const rfApi = useReactFlow()
  const rf = useRef(rfApi)
  rf.current = rfApi
  const last = useRef('')
  useEffect(() => {
    if (size === '0x0') return
    // `tick` is the app-owned Fit View trigger: bumping it re-runs the same
    // bounds math after a manual zoom, which the one-shot sig|size key never did.
    const key = `${sig}|${size}|${tick}`
    if (last.current === key) return
    last.current = key
    const t = setTimeout(() => {
      const nodes = rf.current.getNodes()
      if (!nodes.length) return
      const [cw, ch] = size.split('x').map(Number)
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      for (const n of nodes) {
        const w = n.measured?.width ?? W, h = n.measured?.height ?? H_STEP
        x0 = Math.min(x0, n.position.x); y0 = Math.min(y0, n.position.y); x1 = Math.max(x1, n.position.x + w); y1 = Math.max(y1, n.position.y + h)
      }
      const pad = 48
      const fit = Math.min((cw - pad * 2) / (x1 - x0), (ch - pad * 2) / (y1 - y0), 1)
      // On a phone the readable floor would crop the branches off the right
      // edge (the flow is wider than the screen): fit means EVERYTHING fits,
      // so the floor scales down with the container and the owner can pinch
      // or pan in from there.
      const floor = cw < 640 ? 0.25 : 0.62
      const z = Math.max(fit, floor)
      const vx = (cw - (x1 - x0) * z) / 2 - x0 * z
      const vy = fit >= floor ? (ch - (y1 - y0) * z) / 2 - y0 * z : pad - y0 * z
      void rf.current.setViewport({ x: vx, y: vy, zoom: z }, { duration: 250 })
    }, 80)
    return () => clearTimeout(t)
  }, [sig, size, tick])
  return null
}

/**
 * If drawing the flow ever throws (a malformed transient graph, a React Flow
 * hiccup), the canvas used to unmount and stay blank until a full page
 * reload. The boundary keeps the rest of the page alive and offers a
 * one-click remount of just the canvas.
 */
class FlowBoundary extends Component<{ children: ReactNode; onReset: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (this.state.failed) {
      return (
        <div className="grid h-full min-h-64 place-items-center p-6 text-center">
          <div>
            <p className="text-sm font-medium">The flow could not be drawn</p>
            <p className="mx-auto mt-1 max-w-xs text-meta text-muted-foreground">Your automation is saved as a draft. Reload just the flow to keep editing.</p>
            <Button variant="custom"
              type="button"
              onClick={this.props.onReset}
              className="mt-3 rounded-lg border border-border bg-card px-3 py-1.5 text-[12.5px] font-medium text-muted-foreground shadow-xs transition-colors hover:border-primary/40 hover:text-foreground"
            >
              Reload the flow
            </Button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

/** A content signature for a built node/edge: two builds whose signatures
 * match are interchangeable, so the previous object can be reused as-is. */
function flowSig(data: unknown): string {
  try {
    return JSON.stringify(data) ?? ''
  } catch {
    return ''
  }
}

export function FlowCanvas({ graph, stats, runInfo, nextRunAt, aiChip, issues, states, selected, readonly, actions, className }: {
  graph: GraphData; stats?: Record<string, NodeStat>; runInfo?: Record<string, NodeRun>; nextRunAt?: string | null; aiChip?: string; issues?: Issue[]; states?: Record<string, string>; selected?: string | null; readonly?: boolean; actions: Omit<Actions, 'readonly'>; className?: string
}) {
  // Reconcile every rebuild against the previous one, reusing the previous
  // node/edge object whenever its content signature and position are
  // unchanged. This is load-bearing, not a speed tweak: React Flow (v13)
  // re-adopts any node whose object identity changed and resets its
  // measured size and handle bounds in the process, and a node with no
  // measured size renders visibility:hidden (edges to it do not draw at
  // all) until the ResizeObserver re-measures it. buildFlow returns fresh
  // objects on every rebuild, and rebuilds are constant while editing —
  // the live overlay on every keystroke, the issues list's identity on
  // every render, the graph refetch after every save — so without this,
  // every rebuild hid the whole canvas and bet it on a full
  // re-measurement cycle landing; in the burst of rebuilds around a save
  // that cycle could fail to complete and the canvas stayed blank until a
  // full page reload. With the reconcile, an unchanged node keeps its
  // identity, React Flow's equality check keeps its internals (measured
  // size included), and only the node that actually changed is
  // re-adopted — and it stays visible while it re-measures thanks to the
  // initialWidth/initialHeight buildFlow stamps on it.
  const prevFlow = useRef<{ nodes: Node[]; edges: Edge[] }>({ nodes: [], edges: [] })
  // Ids of the nodes the latest rebuild re-minted (did not reuse): the set
  // Remeasure force-measures after the rebuild paints (see Remeasure).
  const reminted = useRef<string[]>([])
  const flow = useMemo(() => {
    const fresh = buildFlow(graph, { stats, runInfo, nextRunAt, aiChip, issues, states, selected })
    const prevNodes = new Map(prevFlow.current.nodes.map((n) => [n.id, n]))
    const nodes = fresh.nodes.map((n) => {
      const p = prevNodes.get(n.id)
      return p && p.type === n.type && p.position.x === n.position.x && p.position.y === n.position.y && flowSig(p.data) === flowSig(n.data) ? p : n
    })
    reminted.current = nodes.filter((n) => prevNodes.get(n.id) !== n).map((n) => n.id)
    const prevEdges = new Map(prevFlow.current.edges.map((e) => [e.id, e]))
    const edges = fresh.edges.map((e) => {
      const p = prevEdges.get(e.id)
      return p && p.source === e.source && p.target === e.target && p.sourceHandle === e.sourceHandle && p.targetHandle === e.targetHandle && flowSig(p.data) === flowSig(e.data) ? p : e
    })
    const out = { nodes, edges }
    prevFlow.current = out
    return out
  }, [graph, stats, runInfo, nextRunAt, aiChip, issues, states, selected])
  const sig = useMemo(() => flow.nodes.map((n) => n.id).join('|'), [flow.nodes])
  const value = useMemo(() => ({ ...actions, readonly: !!readonly }), [actions, readonly])
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState('0x0')
  const [fitTick, setFitTick] = useState(0)
  const [resetKey, setResetKey] = useState(0)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize(`${Math.round(el.clientWidth)}x${Math.round(el.clientHeight)}`))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <Ctx.Provider value={value}>
      <div ref={box} className={cn('relative overflow-hidden rounded-xl border border-border bg-muted/30', className)} data-testid="flow-canvas">
        <FlowBoundary key={resetKey} onReset={() => setResetKey((k) => k + 1)}>
        <ReactFlowProvider>
          <ReactFlow
            nodes={flow.nodes}
            edges={flow.edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable
            minZoom={0.3}
            maxZoom={1.4}
            proOptions={{ hideAttribution: true }}
            zoomOnDoubleClick={false}
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="var(--color-border)" />
            <Controls showInteractive={false} position="bottom-right" className="!m-3 overflow-hidden !rounded-lg !border !border-border !bg-card !shadow-xs [&>button]:!size-9 [&>button]:!border-border [&>button]:!bg-card [&>button]:max-md:!size-11" />
            <Fit sig={sig} size={size} tick={fitTick} />
            <Remeasure flow={flow} ids={reminted.current} />
          </ReactFlow>
        </ReactFlowProvider>
        </FlowBoundary>
        {/* App-owned Fit View: the single fit path. Bumping fitTick re-runs the
            same bounds math as the automatic Fit, so zoom-in then Fit restores
            the flow instead of leaving it zoomed. */}
        <Button variant="custom"
          type="button"
          onClick={() => setFitTick((t) => t + 1)}
          aria-label="Fit view"
          title="Fit view"
          className="absolute top-3 right-3 z-10 flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[12.5px] font-medium text-muted-foreground shadow-xs transition-colors hover:border-primary/40 hover:text-foreground max-md:min-h-11"
        >
          <Maximize className="size-3.5" />
          Fit view
        </Button>
      </div>
    </Ctx.Provider>
  )
}
