'use client'

/**
 * BLD-FEAT-019: Responsive Drag-to-Reorder & Mobile-Safe Visual Nudge / Spacing Handles.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  GripVertical,
  Minus,
  Plus,
  Redo2,
  RotateCcw,
  ShieldCheck,
  Undo2,
} from 'lucide-react'
import {
  DEFAULT_VISUAL_LAYOUT,
  TAILWIND_SPACING_STEPS,
  buildResponsiveLayoutClasses,
  buildVisualEditPatch,
  clampNudgeOffset,
  toVisualEditRequest,
  planReorderRequests,
  planSingleSectionMove,
  reorderSiblings as reorderSections,
  sectionsFromPreview,
  REORDER_NEEDS_SELECTION,
  type ReorderSection,
  type SelectedElement,
  type VisualAlign,
  type VisualEditPatchPayload,
  type VisualLayoutAction,
  type VisualLayoutState,
} from '@/lib/agent-lab/preview-bridge'
import { HarborPulseDot } from '../harbor-ui'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

type SectionSlot = ReorderSection

function nextSpacingStep(current: number, dir: -1 | 1): number {
  const idx = TAILWIND_SPACING_STEPS.findIndex((s) => s >= current)
  const curIdx = idx === -1 ? TAILWIND_SPACING_STEPS.length - 1 : idx
  const nextIdx = Math.max(0, Math.min(TAILWIND_SPACING_STEPS.length - 1, curIdx + dir))
  return TAILWIND_SPACING_STEPS[nextIdx]
}

export function LayoutNudgeToolbar({
  chat,
  app = null,
  activeEl,
  viewport = 'desktop',
  running = false,
  onApplyLive,
  onSaved,
}: {
  chat: string
  app?: string | null
  activeEl: SelectedElement | null
  viewport?: 'desktop' | 'tablet' | 'mobile'
  running?: boolean
  onApplyLive?: (patch: VisualEditPatchPayload) => void
  onSaved?: () => void
}) {
  const [layout, setLayout] = useState<VisualLayoutState>(DEFAULT_VISUAL_LAYOUT)
  const previewSections = useMemo(() => sectionsFromPreview(activeEl), [activeEl])
  const [slots, setSlots] = useState<SectionSlot[]>(previewSections)
  useEffect(() => {
    setSlots(previewSections)
  }, [previewSections])
  const [dragIdx, setDragIdx] = useState<number | null>(null)
  const [overIdx, setOverIdx] = useState<number | null>(null)
  const [history, setHistory] = useState<{ layout: VisualLayoutState; slots: SectionSlot[]; steps: number }[]>([])
  const [redoStack, setRedoStack] = useState<{ layout: VisualLayoutState; slots: SectionSlot[]; steps: number }[]>([])
  const [serverHistory, setServerHistory] = useState<{ canUndo: boolean; canRedo: boolean }>({ canUndo: false, canRedo: false })
  const [saving, setSaving] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const endpoint = '/api/builder/projects/' + encodeURIComponent(chat) + '/visual-edit'

  const commitPatch = useCallback(
    async (
      action: VisualLayoutAction,
      nextLayout: VisualLayoutState,
      nextSlots: SectionSlot[],
      extra?: { fromIndex?: number; toIndex?: number; direction?: 'up' | 'down' },
      pushUndo = true,
    ) => {
      const patch = buildVisualEditPatch(activeEl, action, { ...nextLayout, ...extra })
      // A patch with no source file, element id or tagged location can never be written back (the backend
      // answers 400 "file is required"). Refuse honestly instead of posting a save that cannot succeed.
      if (!patch.file && !patch.elementId && !patch.dataTransovoLoc) {
        setStatusMsg('Select a section in the preview first — layout changes save against the selected section’s source.')
        return
      }
      const prevLayout = layout
      const prevSlots = slots
      setLayout(nextLayout)
      setSlots(nextSlots)
      onApplyLive?.(patch)

      setSaving(true)
      setStatusMsg(null)
      // On any failure the preview and the local state go back to the last saved layout: what the customer
      // sees must never claim a state the source does not have.
      const rollback = () => {
        setLayout(prevLayout)
        setSlots(prevSlots)
        onApplyLive?.(buildVisualEditPatch(activeEl, action, { ...prevLayout, ...extra }))
      }
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(toVisualEditRequest(patch, viewport, app)),
        })
        const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; canUndo?: boolean; canRedo?: boolean } | null
        if (res.ok && data && data.ok !== false && !data.error) {
          // Only a confirmed write earns an undo step, so the local history and the server's history stay in
          // step (before, a failed save still stacked local history and Undo/Redo diverged from the source).
          if (pushUndo) {
            setHistory((h) => [...h.slice(-24), { layout: prevLayout, slots: prevSlots, steps: 1 }])
            setRedoStack([])
          }
          setServerHistory({ canUndo: data.canUndo ?? true, canRedo: data.canRedo ?? false })
          setStatusMsg('Saved to your site')
          onSaved?.()
        } else if (res.status === 401 || res.status === 403) {
          rollback()
          setStatusMsg('Shown in preview only — sign in again to save layout changes to your site.')
        } else {
          rollback()
          setStatusMsg(data?.error ? `Shown in preview only — ${data.error}` : 'Shown in preview only — we could not save this layout change to your site. Try again.')
        }
      } catch {
        rollback()
        setStatusMsg('Shown in preview only — we could not save this layout change to your site. Try again.')
      } finally {
        setSaving(false)
      }
    },
    [activeEl, app, endpoint, layout, onApplyLive, onSaved, slots, viewport],
  )

  /** Undo / redo restore the previous source snapshot from the server-side visual-edit history stack. */
  const runHistory = useCallback(
    async (action: 'undo' | 'redo') => {
      if (running || saving) return
      // A multi-position drag is several adjacent swaps on the server, so undo/redo replays the same number of steps.
      const repeats = Math.max(1, (action === 'undo' ? history[history.length - 1]?.steps : redoStack[redoStack.length - 1]?.steps) ?? 1)
      const localEntry = action === 'undo' ? history[history.length - 1] : redoStack[redoStack.length - 1]
      if (!localEntry && !(action === 'undo' ? serverHistory.canUndo : serverHistory.canRedo)) {
        return
      }
      setSaving(true)
      setStatusMsg(null)
      try {
        let res: Response | null = null
        let data: { ok?: boolean; error?: string; canUndo?: boolean; canRedo?: boolean } | null = null
        for (let i = 0; i < repeats; i++) {
          res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action, ...(app ? { app } : {}), viewport: viewport === 'mobile' ? 'mobile' : 'desktop', rebuild: i === repeats - 1 }),
          })
          data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; canUndo?: boolean; canRedo?: boolean } | null
          if (!res.ok || !data || data.ok === false || data.error) break
        }
        if (res && res.ok && data && data.ok !== false && !data.error) {
          // The server confirmed: only now move the local state, so a failed undo/redo never leaves the
          // preview showing a state the source does not have.
          if (action === 'undo' && localEntry) {
            setHistory((h) => h.slice(0, -1))
            setRedoStack((r) => [...r, { layout, slots, steps: localEntry.steps }])
            setLayout(localEntry.layout)
            setSlots(localEntry.slots)
            onApplyLive?.(buildVisualEditPatch(activeEl, 'spacing', localEntry.layout))
          } else if (action === 'redo' && localEntry) {
            setRedoStack((r) => r.slice(0, -1))
            setHistory((h) => [...h, { layout, slots, steps: localEntry.steps }])
            setLayout(localEntry.layout)
            setSlots(localEntry.slots)
            onApplyLive?.(buildVisualEditPatch(activeEl, 'spacing', localEntry.layout))
          }
          // A successful undo always creates a redoable step (and a redo an undoable one): when the server
          // does not report the flags, keep the action's own consequence instead of forcing Redo disabled.
          setServerHistory({
            canUndo: data.canUndo ?? (action === 'redo' ? true : serverHistory.canUndo),
            canRedo: data.canRedo ?? (action === 'undo' ? true : serverHistory.canRedo),
          })
          setStatusMsg(action === 'undo' ? 'Undid the last layout change' : 'Redid the layout change')
          onSaved?.()
        } else {
          setStatusMsg(data?.error ?? (action === 'undo' ? 'We could not undo that layout change. Try again.' : 'We could not redo that layout change. Try again.'))
        }
      } catch {
        setStatusMsg(action === 'undo' ? 'We could not undo that layout change. Try again.' : 'We could not redo that layout change. Try again.')
      } finally {
        setSaving(false)
      }
    },
    [activeEl, app, endpoint, history, layout, onApplyLive, onSaved, redoStack, running, saving, serverHistory, slots, viewport],
  )

  const undo = useCallback(() => void runHistory('undo'), [runHistory])
  const redo = useCallback(() => void runHistory('redo'), [runHistory])

  // Read the persisted undo/redo history once per project (event-driven; no polling).
  useEffect(() => {
    if (!chat) return
    const ctl = new AbortController()
    fetch(endpoint, { cache: 'no-store', signal: ctl.signal })
      .then(async (r) => (r.ok ? ((await r.json()) as { canUndo?: boolean; canRedo?: boolean }) : null))
      .then((d) => {
        if (d) setServerHistory({ canUndo: d.canUndo === true, canRedo: d.canRedo === true })
      })
      .catch(() => {})
    return () => ctl.abort()
  }, [chat, endpoint])

  const resetPosition = useCallback(() => {
    if (running) return
    void commitPatch('reset', DEFAULT_VISUAL_LAYOUT, slots)
  }, [commitPatch, running, slots])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      e.preventDefault()
      if (e.shiftKey) redo()
      else undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [redo, undo])

  const applyAlign = (align: VisualAlign) => {
    const next = { ...layout, align: layout.align === align ? null : align }
    void commitPatch('align', next, slots)
  }

  const adjustSpacing = (key: 'marginTop' | 'marginBottom' | 'paddingX' | 'paddingY' | 'gap', dir: -1 | 1) => {
    const next = { ...layout, [key]: nextSpacingStep(layout[key], dir) }
    void commitPatch('spacing', next, slots)
  }

  const nudge = (dx: number, dy: number) => {
    const nextX = clampNudgeOffset(layout.nudgeX + dx, 'x', viewport)
    const nextY = clampNudgeOffset(layout.nudgeY + dy, 'y', viewport)
    const next = { ...layout, nudgeX: nextX, nudgeY: nextY }
    void commitPatch('nudge', next, slots)
  }

  /**
   * Move a source-mapped section. Never posts without a file (the backend answers 400 "file is required").
   * Multi-position moves become sequential adjacent swaps of the dragged section; stops at the first failure.
   */
  const moveSlot = async (fromIndex: number, toIndex: number, edge?: 'up' | 'down') => {
    if (running || saving) return
    const single = slots.length === 1
    if (!single && (fromIndex === toIndex || toIndex < 0 || toIndex >= slots.length)) return
    const dragged = slots[fromIndex]
    let bodies = single ? [] : planReorderRequests(slots, fromIndex, toIndex, viewport, app)
    if (single && edge) bodies = dragged ? planSingleSectionMove(dragged, edge, viewport, app) : []
    if (!bodies.length) {
      if (!dragged?.file) setStatusMsg(REORDER_NEEDS_SELECTION)
      return
    }
    const nextSlots = single ? slots : reorderSections(slots, fromIndex, toIndex)
    const prevSlots = slots
    const prevLayout = layout
    setHistory((h) => [...h.slice(-24), { layout, slots, steps: bodies.length }])
    setRedoStack([])
    setSlots(nextSlots)
    onApplyLive?.(buildVisualEditPatch(activeEl, 'reorder', { ...layout, fromIndex, toIndex, direction: toIndex < fromIndex ? 'up' : 'down' }))
    setSaving(true)
    setStatusMsg(null)
    // A failed save restores the previous order everywhere (list, preview, undo stack): the reorder only
    // counts once the source write has actually landed.
    const rollback = () => {
      setHistory((h) => h.slice(0, -1))
      setSlots(prevSlots)
      onApplyLive?.(buildVisualEditPatch(activeEl, 'reorder', { ...prevLayout, fromIndex: toIndex, toIndex: fromIndex, direction: toIndex < fromIndex ? 'down' : 'up' }))
    }
    try {
      type StepResult = { ok?: boolean; error?: string; canUndo?: boolean; canRedo?: boolean }
      let last: StepResult | null = null
      for (const body of bodies) {
        const res = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        last = (await res.json().catch(() => null)) as StepResult | null
        if (!res.ok || !last || last.ok === false || last.error) {
          rollback()
          setStatusMsg(last?.error ? `Shown in preview only — ${last.error}` : 'Shown in preview only — we could not save this new section order to your site. Try again.')
          return
        }
      }
      setServerHistory({ canUndo: last?.canUndo ?? true, canRedo: last?.canRedo ?? false })
      setStatusMsg('Saved to your site')
      onSaved?.()
    } catch {
      rollback()
      setStatusMsg('Shown in preview only — we could not save this new section order to your site. Try again.')
    } finally {
      setSaving(false)
    }
  }

  const generatedClasses = buildResponsiveLayoutClasses(layout)
  const isMobileViewport = viewport === 'mobile'

  return (
    <div data-testid="builder-layout-nudge-toolbar" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-2.5 py-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-900">
            {activeEl ? '<' + activeEl.tag + '>' : 'Active Section / Block'}
          </div>
          <div className="truncate text-[11px] text-slate-500">
            {activeEl?.selector || 'Click any element in preview or reorder sections below'}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-sm"
            type="button"
            onClick={undo}
            disabled={(!history.length && !serverHistory.canUndo) || running || saving}
            aria-label="Undo layout edit"
            title="Undo (⌘Z)"
            className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 max-md:min-h-11 max-md:min-w-11"
          >
            <Undo2 className="size-3.5" />
          </Button>
          <Button variant="outline" size="icon-sm"
            type="button"
            onClick={redo}
            disabled={(!redoStack.length && !serverHistory.canRedo) || running || saving}
            aria-label="Redo layout edit"
            title="Redo (⌘⇧Z)"
            className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 max-md:min-h-11 max-md:min-w-11"
          >
            <Redo2 className="size-3.5" />
          </Button>
          <Button variant="outline" size="sm"
            type="button"
            onClick={resetPosition}
            disabled={running}
            aria-label="Reset Position"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-40 max-md:min-h-11"
          >
            <RotateCcw className="size-3.5" />
            <span>Reset</span>
          </Button>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Drag to Reorder Sections
          </span>
          <span className="text-[11px] text-slate-400">Flex / Grid flow</span>
        </div>
        {slots.length === 0 && (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-2.5 py-2 text-[11px] text-slate-500" data-testid="builder-reorder-hint">
            {REORDER_NEEDS_SELECTION}
          </p>
        )}
        {slots.length === 1 && (
          <p className="text-[11px] text-slate-500" data-testid="builder-reorder-single-hint">
            Use the arrows to move the selected section among its neighbours. Select the surrounding container to drag several sections.
          </p>
        )}
        <div className="space-y-1" data-testid="builder-reorder-list">
          {slots.map((slot, idx) => (
            <div key={slot.id} className="relative">
              {overIdx === idx && dragIdx !== null && dragIdx !== idx && (
                <div
                  data-testid="builder-drop-indicator"
                  className="mb-1 h-0.5 w-full rounded-full bg-blue-600 shadow-[0_0_8px_rgba(37,99,235,0.6)]"
                />
              )}
              <div
                draggable={!running}
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => {
                  e.preventDefault()
                  if (overIdx !== idx) setOverIdx(idx)
                }}
                onDragLeave={() => {
                  if (overIdx === idx) setOverIdx(null)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  if (dragIdx !== null && dragIdx !== idx) moveSlot(dragIdx, idx)
                  setDragIdx(null)
                  setOverIdx(null)
                }}
                onDragEnd={() => {
                  setDragIdx(null)
                  setOverIdx(null)
                }}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-xl border bg-white px-2.5 py-1.5 text-xs transition-colors',
                  dragIdx === idx ? 'border-blue-400 bg-blue-50/50 opacity-70' : 'border-slate-200 hover:border-slate-300',
                )}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <GripVertical className="size-3.5 shrink-0 cursor-grab text-slate-400" />
                  <span className="truncate font-medium text-slate-800">{slot.label}</span>
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  <Button variant="ghost" size="icon-xs"
                    type="button"
                    disabled={(slots.length > 1 && idx === 0) || running || saving}
                    onClick={() => moveSlot(idx, idx - 1, 'up')}
                    aria-label={'Move ' + slot.label + ' up'}
                    className="inline-flex size-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 max-md:min-h-11 max-md:min-w-11"
                  >
                    <ArrowUp className="size-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon-xs"
                    type="button"
                    disabled={(slots.length > 1 && idx === slots.length - 1) || running || saving}
                    onClick={() => moveSlot(idx, idx + 1, 'down')}
                    aria-label={'Move ' + slot.label + ' down'}
                    className="inline-flex size-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 max-md:min-h-11 max-md:min-w-11"
                  >
                    <ArrowDown className="size-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Alignment</span>
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
          {(
            [
              { id: 'left', label: 'Left', Icon: AlignLeft },
              { id: 'center', label: 'Center', Icon: AlignCenter },
              { id: 'right', label: 'Right', Icon: AlignRight },
            ] as const
          ).map(({ id, label, Icon }) => (
            <Button variant="ghost" size="sm"
              key={id}
              type="button"
              aria-pressed={layout.align === id}
              onClick={() => applyAlign(id)}
              className={cn(
                'inline-flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-all max-md:min-h-11',
                layout.align === id
                  ? 'bg-white text-blue-700 shadow-xs ring-1 ring-blue-200'
                  : 'text-slate-600 hover:text-slate-900',
              )}
            >
              <Icon className="size-3.5" />
              <span>{label}</span>
            </Button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Spacing &amp; Padding
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { key: 'marginTop', label: 'Margin Top', prefix: 'mt' },
              { key: 'marginBottom', label: 'Margin Bottom', prefix: 'mb' },
              { key: 'paddingX', label: 'Padding X', prefix: 'px' },
              { key: 'paddingY', label: 'Padding Y', prefix: 'py' },
              { key: 'gap', label: 'Gap', prefix: 'gap' },
            ] as const
          ).map(({ key, label, prefix }) => (
            <div
              key={key}
              className="flex flex-wrap items-center justify-between gap-x-1 gap-y-1 rounded-xl border border-slate-200 bg-white px-2 py-1.5"
            >
              <div className="min-w-0 shrink-0">
                <div className="whitespace-nowrap text-[10px] font-medium text-slate-500" data-spacing-label={key}>{label}</div>
                <div className="font-mono text-[11px] font-semibold text-slate-800">
                  {prefix}-{layout[key]}
                </div>
              </div>
              <div className="flex items-center gap-0.5">
                <Button variant="ghost" size="icon-xs"
                  type="button"
                  onClick={() => adjustSpacing(key, -1)}
                  aria-label={'Decrease ' + label}
                  className="inline-flex size-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 max-md:min-h-11 max-md:min-w-11"
                >
                  <Minus className="size-3" />
                </Button>
                <Button variant="ghost" size="icon-xs"
                  type="button"
                  onClick={() => adjustSpacing(key, 1)}
                  aria-label={'Increase ' + label}
                  className="inline-flex size-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 max-md:min-h-11 max-md:min-w-11"
                >
                  <Plus className="size-3" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-700">
            Visual Nudge (Desktop md:)
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
            <ShieldCheck className="size-3" />
            Mobile-safe 0px overflow
          </span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="grid grid-cols-3 gap-1">
            <div />
            <Button variant="outline" size="icon-sm"
              type="button"
              onClick={() => nudge(0, -4)}
              aria-label="Nudge up 4px"
              className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50 max-md:min-h-11 max-md:min-w-11"
            >
              <ArrowUp className="size-3.5" />
            </Button>
            <div />
            <Button variant="outline" size="icon-sm"
              type="button"
              disabled={isMobileViewport}
              onClick={() => nudge(-4, 0)}
              aria-label="Nudge left 4px"
              className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50 disabled:opacity-35 max-md:min-h-11 max-md:min-w-11"
            >
              <ArrowLeft className="size-3.5" />
            </Button>
            <Button variant="ghost" size="icon-sm"
              type="button"
              onClick={() => void commitPatch('nudge', { ...layout, nudgeX: 0, nudgeY: 0 }, slots)}
              aria-label="Center nudge offset"
              className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 font-mono text-[10px] font-semibold text-slate-700 hover:bg-slate-200 max-md:min-h-11 max-md:min-w-11"
            >
              0
            </Button>
            <Button variant="outline" size="icon-sm"
              type="button"
              disabled={isMobileViewport}
              onClick={() => nudge(4, 0)}
              aria-label="Nudge right 4px"
              className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50 disabled:opacity-35 max-md:min-h-11 max-md:min-w-11"
            >
              <ArrowRight className="size-3.5" />
            </Button>
            <div />
            <Button variant="outline" size="icon-sm"
              type="button"
              onClick={() => nudge(0, 4)}
              aria-label="Nudge down 4px"
              className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50 max-md:min-h-11 max-md:min-w-11"
            >
              <ArrowDown className="size-3.5" />
            </Button>
            <div />
          </div>

          <div className="min-w-0 flex-1 space-y-1 text-right">
            <div className="font-mono text-xs font-semibold text-slate-800">
              X: {layout.nudgeX}px · Y: {layout.nudgeY}px
            </div>
            <p className="whitespace-normal break-words text-[11px] leading-snug text-slate-500 [overflow-wrap:anywhere]" data-testid="layout-nudge-helper">
              {isMobileViewport
                ? 'Horizontal nudge is locked on Mobile (390px) to guarantee 0px overflow.'
                : 'Uses md:translate-* classes so 390px mobile resets cleanly to natural flow.'}
            </p>
          </div>
        </div>

        {generatedClasses.length > 0 && (
          <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-blue-700">
            {generatedClasses.join(' ')}
          </div>
        )}
      </div>

      {(saving || statusMsg) && (
        <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
          {saving && <HarborPulseDot />}
          <span>{saving ? 'Writing responsive classes to source…' : statusMsg}</span>
        </div>
      )}
    </div>
  )
}
