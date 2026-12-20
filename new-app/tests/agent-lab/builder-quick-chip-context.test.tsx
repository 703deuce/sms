// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'
import { createRef } from 'react'
import fs from 'node:fs'
import path from 'node:path'
import { useVisualEdits } from '@/components/agent-lab/builder/code-mode/visual-edit'
import { customerSafeSendError } from '@/components/agent-lab/builder/builder-page'
import { WORKSPACE_QUICK_CHIPS } from '@/lib/agent-lab/builder-ux'

// Build Verifier 762f9b82c, Builder V1 #2: clicking the "Elevate hero layout" quick-action chip printed the raw JS error
// "sf.takeContext is not a function". Root cause: the V1 rewrite called visual.takeContext() on the object returned by
// useVisualEdits, which only exposes contextFor(view) / clearContext(), and it passed props the hook never reads.
const PAGE = fs.readFileSync(path.join(process.cwd(), 'components/agent-lab/builder/builder-page.tsx'), 'utf8')

afterEach(cleanup)

describe('Builder workspace quick-action chips send with real select-and-ask context', () => {
  it('useVisualEdits exposes contextFor/clearContext and has no takeContext', () => {
    const frameRef = createRef<HTMLIFrameElement>()
    const { result } = renderHook(() =>
      useVisualEdits({ chat: 'c1', base: null, status: null, frameRef, onSaved: () => {}, onAskAgent: () => {} }),
    )
    const visual = result.current as unknown as Record<string, unknown>
    expect(typeof visual.contextFor).toBe('function')
    expect(typeof visual.clearContext).toBe('function')
    expect(visual.takeContext).toBeUndefined()
    expect(() => (visual.takeContext as () => unknown)()).toThrow(TypeError)
    const ctx = result.current.contextFor({ pane: 'preview', device: 'desktop', mobileTab: 'chat' })
    expect(ctx === null || typeof ctx === 'object').toBe(true)
  })

  it('the composer send path (chips, Send, Publish "ask") calls contextFor, never takeContext', () => {
    expect(PAGE.includes('takeContext')).toBe(false)
    expect(PAGE.includes('visual.contextFor({ pane, device, mobileTab })')).toBe(true)
    expect(PAGE.includes('visual.clearContext()')).toBe(true)
    expect(PAGE.includes('onClick={() => void ask(chip.ask)}')).toBe(true)
  })

  it('wires useVisualEdits with the props the hook actually reads', () => {
    const start = PAGE.indexOf('const visual = useVisualEdits({')
    const call = PAGE.slice(start, PAGE.indexOf('})', start))
    for (const prop of ['base,', 'status: pStatus', 'frameRef,', 'onAskAgent:', 'running,']) expect(call.includes(prop)).toBe(true)
    for (const bad of ['frame: frameRef', 'origin:', 'onStatus:']) expect(call.includes(bad)).toBe(false)
  })

  it('every workspace quick-action chip has a plain-English ask', () => {
    expect(WORKSPACE_QUICK_CHIPS.length).toBeGreaterThan(1)
    expect(WORKSPACE_QUICK_CHIPS.some((c) => c.label === 'Elevate hero layout')).toBe(true)
    for (const chip of WORKSPACE_QUICK_CHIPS) expect(chip.ask.trim().length).toBeGreaterThan(10)
  })

  it('never shows raw runtime or network errors above the composer', () => {
    const safe = 'Could not send that message. Please try again.'
    expect(customerSafeSendError(new TypeError('sf.takeContext is not a function'))).toBe(safe)
    expect(customerSafeSendError(new TypeError('Failed to fetch'))).toBe(safe)
    expect(customerSafeSendError(new ReferenceError('x is not defined'))).toBe(safe)
    expect(customerSafeSendError(undefined)).toBe(safe)
    expect(customerSafeSendError(new Error('The agent is still working on your last request.'))).toBe(
      'The agent is still working on your last request.',
    )
  })
})
