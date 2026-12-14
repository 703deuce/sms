import { safeNext } from '@/lib/site-access'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Sign in · Transovo', robots: { index: false, follow: false } }

export default async function AccessPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams
  const next = safeNext(sp.next)
  return (
    <main style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem', background: '#0b0d12', color: '#e8eaf0', fontFamily: 'system-ui, sans-serif' }}>
      <form method="post" action="/api/access" style={{ width: '100%', maxWidth: 380, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h1 style={{ fontSize: 22, fontWeight: 600, margin: 0 }}>Sign in to Transovo</h1>
        <p style={{ margin: 0, fontSize: 14, color: '#9aa3b2' }}>This area is private. Enter your access key.</p>
        {sp.error ? <p role="alert" style={{ margin: 0, fontSize: 14, color: '#ff8a8a' }}>That key did not work.</p> : null}
        <input type="hidden" name="next" value={next} />
        <input name="key" type="password" autoComplete="current-password" required autoFocus aria-label="Access key"
          style={{ fontSize: 16, padding: '12px 14px', borderRadius: 10, border: '1px solid #2a2f3a', background: '#12151c', color: 'inherit' }} />
        <button type="submit" style={{ fontSize: 16, padding: '12px 14px', borderRadius: 10, border: 0, background: '#4f7cff', color: '#fff', fontWeight: 600 }}>Continue</button>
      </form>
    </main>
  )
}
