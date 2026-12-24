import { spawn } from 'node:child_process'
import type { CalculatorWidgetData } from '@/lib/free-chat-types'

/**
 * Server-side calculation tool for Transovo Chat (Dec 19 2026, John).
 * Mirrors AgentLab agents, which compute with real tools (`python3`, `date`) and "Not mental math."
 * The Coolify web container has Node 22 but no python3, so calculations run as JavaScript inside an
 * isolated Node subprocess:
 *   - `--experimental-permission`: no filesystem read/write, no child processes, no workers, no addons
 *   - separate vm context with codeGeneration.strings/wasm disabled (no eval / Function escapes)
 *   - network globals removed; dynamic import blocked
 *   - 2.5 s VM timeout + 3 s hard kill, 64 MB heap, 8 KB code cap, 20 KB output cap
 *   - empty environment (no secrets passed to the child)
 */

const RUNNER_SOURCE = String.raw`'use strict';
// Sandboxed calculation runner for Transovo Chat.
// Launched as: node --experimental-permission --max-old-space-size=64 <this file>
// (permission model: no fs read/write, no child_process, no workers, no native addons).
const vm = require('vm');

// Cut off network primitives in this process before any user code runs.
for (const k of ['fetch', 'WebSocket', 'EventSource', 'XMLHttpRequest']) {
  try { Object.defineProperty(globalThis, k, { value: undefined, writable: false, configurable: false }); } catch {}
}

let input = '';
process.on('uncaughtException', (e) => { try { process.stdout.write(JSON.stringify({ ok: false, error: String((e && e.message) || e).slice(0, 300) })); } catch {} process.exit(0); });
process.on('unhandledRejection', (e) => { try { process.stdout.write(JSON.stringify({ ok: false, error: String((e && e.message) || e).slice(0, 300) })); } catch {} process.exit(0); });
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { input += c; if (input.length > 40000) process.exit(3); });
process.stdin.on('end', () => {
  let payload;
  try { payload = JSON.parse(input); } catch { payload = { code: input }; }
  const code = String(payload.code || '');
  const out = [];
  const fmt = (v) => {
    if (typeof v === 'bigint') return v.toString();
    if (v instanceof Date) return isNaN(v.getTime()) ? 'Invalid Date' : v.toISOString();
    if (typeof v === 'object' && v !== null) { try { return JSON.stringify(v, (_k, x) => typeof x === 'bigint' ? x.toString() : x); } catch { return String(v); } }
    return String(v);
  };
  const print = (...args) => { if (out.length < 200) out.push(args.map(fmt).join(' ')); };
  const ymd = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return [y, m - 1, d]; };

  const sandbox = Object.create(null);
  Object.assign(sandbox, {
    print,
    console: Object.freeze({ log: print, info: print, warn: print, error: print }),
    sum: (...xs) => xs.flat().reduce((a, b) => a + b, 0),
    mean: (xs) => xs.reduce((a, b) => a + b, 0) / xs.length,
    median: (xs) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; },
    stdev: (xs, sample = true) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - (sample ? 1 : 0))); },
    variance: (xs, sample = true) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - (sample ? 1 : 0)); },
    round: (x, d = 0) => { const f = 10 ** d; return Math.round((x + Number.EPSILON * Math.abs(x)) * f) / f; },
    factorial: (n) => { let r = 1n; for (let i = 2n; i <= BigInt(n); i++) r *= i; return r; },
    gcd: (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a; },
    combinations: (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return Math.round(r); },
    permutations: (n, k) => { let r = 1; for (let i = 0; i < k; i++) r *= n - i; return r; },
    daysBetween: (a, b) => Math.round((Date.UTC(...ymd(b)) - Date.UTC(...ymd(a))) / 86400000),
    addDays: (a, n) => { const d = new Date(Date.UTC(...ymd(a))); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); },
    weekdayOf: (a) => new Date(Date.UTC(...ymd(a))).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }),
    money: (x) => (Math.round((x + Number.EPSILON * Math.abs(x)) * 100) / 100).toFixed(2),
    Math, Number, BigInt, Date, JSON, Array, Object, String, Boolean, Map, Set, Intl,
    parseFloat, parseInt, isFinite, isNaN, Infinity, NaN, undefined,
  });
  const context = vm.createContext(sandbox, { codeGeneration: { strings: false, wasm: false } });
  const finish = (obj) => { process.stdout.write(JSON.stringify(obj).slice(0, 20000)); };
  try {
    let value;
    let ranAsExpression = false;
    let isExpr = true;
    try { new vm.Script('(' + code + '\n)'); } catch (e) { if (e instanceof SyntaxError) isExpr = false; else throw e; }
    if (isExpr) {
      value = vm.runInContext('(' + code + '\n)', context, { timeout: 2500, importModuleDynamically: () => { throw new Error('import is blocked in the calculation sandbox'); } });
      ranAsExpression = true;
    }
    if (!ranAsExpression) {
      value = vm.runInContext('(function(){\n"use strict";\n' + code + '\n})()', context, { timeout: 2500, importModuleDynamically: () => { throw new Error('import is blocked in the calculation sandbox'); } });
    }
    if (value && typeof value.then === 'function') {
      value.then(
        (v) => finish({ ok: true, result: v === undefined ? out.join('\n') : fmt(v), printed: out }),
        (e) => finish({ ok: false, error: String((e && e.message) || e).slice(0, 400), printed: out }),
      );
      return;
    }
    const result = value === undefined ? out.join('\n') : fmt(value);
    finish({ ok: true, result, printed: out });
  } catch (e) {
    finish({ ok: false, error: String((e && e.message) || e).slice(0, 400), printed: out });
  }
});
`

export type CalculationRecord = { code: string; ok: boolean; result: string }

function formatWidgetCalcResult(n: number): string {
  if (Number.isInteger(n)) return n.toLocaleString('en-US')
  const rounded = Math.round(n * 1e8) / 1e8
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 8 })
}

/** Build an instant calculator card from a successful harness calculate tool result (no regex on user free text). */
export function calculatorWidgetFromHarnessRecord(rec: CalculationRecord): CalculatorWidgetData | null {
  if (!rec.ok) return null
  const code = rec.code.trim()
  if (!code) return null
  const numeric = primaryNumericFromHarnessResult(rec.result)
  if (numeric === null) return null
  return {
    kind: 'calculator',
    expression: code.length > 160 ? `${code.slice(0, 157)}…` : code,
    result: formatWidgetCalcResult(numeric),
  }
}

function primaryNumericFromHarnessResult(raw: string): number | null {
  const cleaned = (raw ?? '').trim()
  if (!cleaned || cleaned.toLowerCase().includes('calculation error')) return null
  const arrowIdx = cleaned.lastIndexOf('=>')
  let candidate = (arrowIdx >= 0 ? cleaned.slice(arrowIdx + 2) : cleaned).trim()
  const firstLine = candidate.split(/\r?\n/).find((l) => l.trim())?.trim() ?? candidate
  candidate = firstLine
  const direct = Number(candidate.replace(/,/g, ''))
  if (Number.isFinite(direct)) return direct
  if (candidate.startsWith('{') || candidate.startsWith('[') || (candidate.startsWith('"') && candidate.endsWith('"'))) {
    try {
      const parsed = JSON.parse(candidate) as unknown
      if (typeof parsed === 'number' && Number.isFinite(parsed)) return parsed
    } catch {
      // not JSON
    }
  }
  return null
}

const MAX_CODE_CHARS = 8000
const HARD_KILL_MS = 3000

let permissionFlagSupported: boolean | null = null
function permissionArgs(): string[] {
  if (permissionFlagSupported === null) {
    const major = Number(process.versions.node.split('.')[0])
    // Node 20–23 expose the permission model behind --experimental-permission; Node 24+ rejects that flag
    // (the vm sandbox, empty env and network-global removal still apply there).
    permissionFlagSupported = major >= 20 && major <= 23
  }
  return permissionFlagSupported ? ['--experimental-permission'] : []
}

export function runCalculation(code: string, signal?: AbortSignal): Promise<CalculationRecord> {
  const src = String(code ?? '')
  if (!src.trim()) return Promise.resolve({ code: src, ok: false, result: 'No calculation code was provided.' })
  if (src.length > MAX_CODE_CHARS) {
    return Promise.resolve({ code: src.slice(0, 200), ok: false, result: `Calculation code is too long (max ${MAX_CODE_CHARS} characters).` })
  }
  return new Promise((resolve) => {
    let stdout = ''
    let settled = false
    const child = spawn(
      process.execPath,
      [...permissionArgs(), '--no-warnings', '--max-old-space-size=64', '-e', RUNNER_SOURCE],
      { stdio: ['pipe', 'pipe', 'ignore'], env: { NODE_ENV: 'production' } },
    )
    const done = (rec: CalculationRecord) => {
      if (settled) return
      settled = true
      clearTimeout(killer)
      signal?.removeEventListener('abort', onAbort)
      resolve(rec)
    }
    const kill = () => {
      try { child.kill('SIGKILL') } catch {}
    }
    const killer = setTimeout(() => {
      kill()
      done({ code: src, ok: false, result: 'Calculation timed out after 3 seconds.' })
    }, HARD_KILL_MS)
    const onAbort = () => {
      kill()
      done({ code: src, ok: false, result: 'Calculation cancelled.' })
    }
    signal?.addEventListener('abort', onAbort, { once: true })

    child.stdout.on('data', (d: Buffer) => {
      if (stdout.length < 40000) stdout += d.toString('utf8')
    })
    child.on('error', (e) => done({ code: src, ok: false, result: `Calculation runner failed: ${e.message}` }))
    child.on('close', () => {
      try {
        const parsed = JSON.parse(stdout) as { ok?: boolean; result?: string; error?: string; printed?: string[] }
        if (parsed.ok) {
          const printed = Array.isArray(parsed.printed) ? parsed.printed : []
          let result = String(parsed.result ?? '')
          if (printed.length && result !== printed.join('\n')) result = `${printed.join('\n')}\n=> ${result}`
          done({ code: src, ok: true, result: result.slice(0, 20000) })
        } else {
          done({ code: src, ok: false, result: `Error: ${String(parsed.error ?? 'calculation failed')}` })
        }
      } catch {
        done({ code: src, ok: false, result: 'Calculation runner returned no result.' })
      }
    })
    child.stdin.on('error', () => {})
    child.stdin.end(JSON.stringify({ code: src }))
  })
}

/** Clock line in the same format AgentLab injects every turn (tools/agent-context on the agent server). */
export function buildClockLine(timeZone?: string | null, now: Date = new Date()): { line: string; timeZone: string } {
  let tz = (timeZone || '').trim() || 'America/New_York'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
  } catch {
    tz = 'America/New_York'
  }
  const partsOf = (d: Date) => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZoneName: 'short',
    }).formatToParts(d)
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
    return get
  }
  const g = partsOf(now)
  const longWeekday = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long' }).format(now)
  // Calendar arithmetic on the user's local Y-M-D (not the server clock)
  const ymdParts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  const [y, m, d] = ymdParts.split('-').map(Number)
  const base = Date.UTC(y, m - 1, d)
  const dayLabel = (offset: number, weekday: 'short' | 'long') => {
    const dt = new Date(base + offset * 86400000)
    const wd = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday }).format(dt)
    const mo = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short' }).format(dt)
    return `${wd} ${mo} ${dt.getUTCDate()}`
  }
  const upcoming = Array.from({ length: 7 }, (_, i) => dayLabel(i, 'short')).join(', ')
  const stamp = `${g('weekday')} ${g('month')} ${g('day')} ${g('year')}, ${g('hour')}:${g('minute')} ${g('dayPeriod')}`
  const line =
    `[Clock] ${stamp} ${tz} (${g('timeZoneName')}). ` +
    `Today ${longWeekday} ${g('month')} ${g('day')}; tomorrow ${dayLabel(1, 'long')}. ` +
    `Upcoming (do not invent weekdays): ${upcoming}. ` +
    `User's zone (browser; Eastern if unknown): read relative dates in it; state times in it unless he asks otherwise; do not look the date or time up.`
  return { line, timeZone: tz }
}

export const NO_MENTAL_MATH_RULE =
  'MATH RULE (zero exceptions): NEVER do ANY math in your head, no matter how trivial or easy it looks — not even 2+2, basic counts, ' +
  'sums, totals, differences, multiplication, division, percentages, ratios, averages, statistics, financial or interest calculations, ' +
  'unit or currency conversions, rounding, or date/time/weekday/interval arithmetic. ALWAYS call the server-side `calculate` tool ' +
  'for every calculation and every numeric result, then report its exact computed result. If a problem needs several steps, use the ' +
  'tool (one call can run multi-line code covering all steps). If the tool returns an error, fix the code and call it again; never ' +
  'fall back to doing the math yourself. Use tools for facts you could get wrong: arithmetic, totals, counts, dates, weekdays and time zones. Not mental math.'

export const CALCULATE_TOOL_DESCRIPTION =
  'Run JavaScript calculation code on the server and return the exact computed result. Use this for EVERY calculation, however simple. ' +
  'Pass a single expression (e.g. "2+2", "14750*(1+0.0635/12)**84") or multi-line code that uses `return` for the final value or `print(...)` to output values. ' +
  'Available: Math, Number, BigInt, Date, JSON, and helpers sum(...), mean(arr), median(arr), stdev(arr), variance(arr), round(x, decimals), money(x) (2-decimal string), ' +
  'factorial(n), gcd(a,b), combinations(n,k), permutations(n,k), daysBetween("YYYY-MM-DD","YYYY-MM-DD"), addDays("YYYY-MM-DD", n), weekdayOf("YYYY-MM-DD"). ' +
  'No file, network, or system access.'
