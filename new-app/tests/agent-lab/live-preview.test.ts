import { afterEach, describe, expect, it, vi } from 'vitest'
import { previewBase, previewIds } from '@/components/agent-lab/agent-lab-preview-card'
import { proxyPreview } from '@/lib/server/agent-lab-preview'

const ID = 'p3jzeocuavxmi5q62jcz5'

describe('live preview links in chat', () => {
  it('finds preview ids in absolute and relative links, once each', () => {
    const t = `Open it: [Course](https://transovo.ai/api/agent-lab/preview/${ID}/) or /api/agent-lab/preview/${ID}/lesson/2 and https://transovo.ai/api/agent-lab/pages/x/`
    expect(previewIds(t)).toEqual([ID])
    expect(previewIds('no links')).toEqual([])
  })
  it('finds sites-domain links (previews and hosted sites), not the apex or look-alikes', () => {
    const t = `Live: https://team-lunch-poll-ab12.sites.transovo.ai/ and https://lisbon-trip.sites.transovo.ai/day/2 then https://transovo.ai/api/agent-lab/preview/${ID}/ https://sites.transovo.ai/ https://x.sites.transovo.ai.evil.com/ end https://bt-9-book.sites.transovo.ai.`
    expect(previewIds(t)).toEqual(['team-lunch-poll-ab12', 'lisbon-trip', ID, 'bt-9-book'])
    expect(previewBase('lisbon-trip')).toBe('https://lisbon-trip.sites.transovo.ai')
    expect(previewBase(ID)).toBe(`/api/agent-lab/preview/${ID}`)
  })
})

describe('preview proxy', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })
  it('forwards only the preview cookie, adds the key, never passes other Set-Cookie', async () => {
    vi.stubEnv('AGENT_LAB_URL', 'http://10.0.0.5:8000')
    vi.stubEnv('AGENT_LAB_TOKEN', 'k')
    const seen: { url?: string; headers?: Headers } = {}
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      seen.url = url; seen.headers = new Headers(init.headers)
      const h = new Headers({ 'content-type': 'text/html' })
      h.append('set-cookie', 'alpv=abcdefghijklmnopqrstuv; Path=/api/agent-lab/preview/x/')
      h.append('set-cookie', 'session=evil; Path=/')
      return new Response('<p>ok</p>', { status: 200, headers: h })
    }))
    const req = new Request(`https://transovo.ai/api/agent-lab/preview/${ID}/api/me?x=1`, { headers: { cookie: 'next-auth.session-token=SECRET; alpv=abcdefghijklmnopqrstuv', 'x-al-preview-visitor': 'v' } })
    const res = await proxyPreview(req, ID, ['api', 'me'])
    expect(seen.url).toBe(`http://10.0.0.5:6096/p/${ID}/api/me?x=1`)
    expect(seen.headers?.get('cookie')).toBe('alpv=abcdefghijklmnopqrstuv')
    expect(seen.headers?.get('x-session-api-key')).toBe('k')
    expect(res.headers.getSetCookie()).toEqual(['alpv=abcdefghijklmnopqrstuv; Path=/api/agent-lab/preview/x/'])
  })
  it('refuses bad ids and dot segments', async () => {
    expect((await proxyPreview(new Request('https://t/x'), 'nope', null)).status).toBe(404)
    expect((await proxyPreview(new Request('https://t/x'), ID, ['..', 'x'])).status).toBe(404)
  })
})
