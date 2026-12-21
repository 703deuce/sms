// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, waitFor } from '@testing-library/react'
import { PreviewPane } from '@/components/agent-lab/builder/preview-pane'
import { bridgeQuery } from '@/lib/agent-lab/preview-bridge'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('PreviewPane visual-edit wiring', () => {
  it('renders the iframe with r, al-edit and al-s and reports the registry status with zero network requests', async () => {
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (u: string) => { calls.push(String(u)); return new Response(JSON.stringify({ status: 'live', kind: 'static' }), { status: 200, headers: { 'content-type': 'application/json' } }) }))
    const onStatus = vi.fn()
    const { container } = render(
      <PreviewPane base="https://meridian-dental-ops-8r45.sites.transovo.ai" device="desktop" frameKey={2} running={false} query={bridgeQuery('https://transovo.ai', 'sess42')} onStatus={onStatus} previewStatus={{ name: 'meridian-dental-ops-8r45', kind: 'static' }} />,
    )
    const src = container.querySelector('iframe')!.getAttribute('src')!
    const u = new URL(src)
    expect(u.searchParams.get('r')).toBe('2')
    expect(u.searchParams.get('al-edit')).toBe('https://transovo.ai')
    expect(u.searchParams.get('al-s')).toBe('sess42')
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith({ name: 'meridian-dental-ops-8r45', kind: 'static' }))
    expect(calls).toEqual([])
  })
})
