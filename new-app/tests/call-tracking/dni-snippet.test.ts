// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

type T = {
  formatLike: (to: string, sample: string) => string
  swapText: (t: string, r: unknown[]) => string
  swapHref: (h: string, r: unknown[]) => string
  makeRules: (swap: { from: string; formats: string[] }[], to: string) => unknown[]
}
let t: T

const FORMATS = ['(703) 555-0142', '703-555-0142', '703.555.0142', '703 555 0142', '7035550142', '+17035550142', '+1 703-555-0142', '1-703-555-0142']

beforeAll(() => {
  const src = readFileSync(join(__dirname, '../../public/t.js'), 'utf8')
  // eslint-disable-next-line no-new-func
  new Function(src).call(window)
  t = (window as unknown as { TransovoCT: { _t: T } }).TransovoCT._t
})

describe('t.js number swap', () => {
  const rules = () => t.makeRules([{ from: '+17035550142', formats: FORMATS }], '+15715550104')
  it.each([
    ['Call us: (703) 555-0142 today', 'Call us: (571) 555-0104 today'],
    ['703-555-0142', '571-555-0104'],
    ['703.555.0142 or text', '571.555.0104 or text'],
    ['Phone 703 555 0142.', 'Phone 571 555 0104.'],
    ['7035550142', '5715550104'],
    ['+17035550142', '+15715550104'],
    ['+1 703-555-0142', '+1 571-555-0104'],
    ['1-703-555-0142', '1-571-555-0104'],
  ])('swaps %s', (input, out) => {
    expect(t.swapText(input, rules())).toBe(out)
  })
  it('does not touch other numbers or longer digit runs', () => {
    expect(t.swapText('Order 17035550142999 and (703) 555-0199', rules())).toBe('Order 17035550142999 and (703) 555-0199')
  })
  it('swaps tel: links in every style', () => {
    expect(t.swapHref('tel:+17035550142', rules())).toBe('tel:+15715550104')
    expect(t.swapHref('tel:703-555-0142', rules())).toBe('tel:5715550104')
    expect(t.swapHref('tel:+1-703-555-0142', rules())).toBe('tel:+15715550104')
    expect(t.swapHref('tel:7035550199', rules())).toBe('tel:7035550199')
    expect(t.swapHref('https://x.com', rules())).toBe('https://x.com')
  })
  it('does nothing without a key', () => {
    expect((window as unknown as { TransovoCT: { started: boolean } }).TransovoCT.started).toBe(false)
  })
})
