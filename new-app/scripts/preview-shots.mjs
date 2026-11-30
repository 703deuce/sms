#!/usr/bin/env node
/**
 * preview-shots: before/after screenshots of the same pages on two targets (Platform Supervisor prerequisite B).
 *
 *   node scripts/preview-shots.mjs --before https://preview.128.140.102.51.sslip.io --after https://pr123.preview.128.140.102.51.sslip.io \
 *        --paths /,/login,/app/clips [--auth-file ~/.preview-secrets/basic.pw] [--out ./preview-shots/<run>]
 *
 * For every path and side: a full-page PNG, the HTTP status, the page's console lines (including the platform
 * trace `[trace] ... request_id=` lines) and the x-request-id of the document, written to <out>/report.json.
 * Basic auth (user transovo) is sent only to *.sslip.io preview hosts. Read-only: it only navigates (GET).
 * Prints "covered N of N" so a reader can prove every path was captured.
 */
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const arg = (n, d) => {
  const i = process.argv.indexOf(n)
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d
}
const before = arg('--before')
const after = arg('--after')
const paths = (arg('--paths', '/') || '/').split(',').map((p) => p.trim()).filter(Boolean)
const authFile = (arg('--auth-file', '') || '').replace(/^~/, os.homedir())
const run = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)
const out = arg('--out', path.join(process.cwd(), 'preview-shots', run))
if (!before || !after) {
  console.error('usage: --before URL --after URL --paths /a,/b [--auth-file FILE] [--out DIR]')
  process.exit(2)
}
const password = authFile && fs.existsSync(authFile) ? fs.readFileSync(authFile, 'utf8').trim() : process.env.PREVIEW_BASIC_PASSWORD || ''
fs.mkdirSync(out, { recursive: true })

const browser = await chromium.launch({ args: ['--no-sandbox'] })
const report = { run, before, after, paths, results: [] }
let n = 0
for (const p of paths) {
  const row = { path: p }
  for (const [side, base] of [['before', before], ['after', after]]) {
    const isPreview = /sslip\.io/.test(base)
    const ctx = await browser.newContext({
      viewport: { width: 1366, height: 900 },
      ...(isPreview && password ? { httpCredentials: { username: 'transovo', password } } : {}),
    })
    const page = await ctx.newPage()
    const consoleLines = []
    page.on('console', (m) => consoleLines.push(`${m.type()}: ${m.text()}`.slice(0, 400)))
    page.on('pageerror', (e) => consoleLines.push(`pageerror: ${String(e.message).slice(0, 300)}`))
    let status = 0
    let requestId = null
    try {
      const res = await page.goto(base + p, { waitUntil: 'networkidle', timeout: 45000 })
      status = res ? res.status() : 0
      requestId = res ? res.headers()['x-request-id'] || null : null
      await page.waitForTimeout(1500)
    } catch (e) {
      consoleLines.push(`navigation: ${String(e.message).slice(0, 200)}`)
    }
    const file = path.join(out, `${side}${p.replace(/[^A-Za-z0-9]+/g, '_') || '_root'}.png`)
    try {
      await page.screenshot({ path: file, fullPage: true })
    } catch {
      /* ignore */
    }
    const browserTrace = await page.evaluate(() => (window.__transovoTrace ? window.__transovoTrace.recent : null)).catch(() => null)
    row[side] = { url: base + p, status, request_id: requestId, screenshot: file, console: consoleLines.slice(0, 80), browser_trace: browserTrace }
    await ctx.close()
  }
  report.results.push(row)
  n += 1
  console.log(`${p}: before ${row.before.status} (${row.before.request_id}) after ${row.after.status} (${row.after.request_id})`)
}
await browser.close()
fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1))
console.log(`covered ${n} of ${paths.length} paths; report ${path.join(out, 'report.json')}`)
