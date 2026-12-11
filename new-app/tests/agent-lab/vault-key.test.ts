import { describe, expect, it } from 'vitest'
import { siteKey } from '@/lib/agent-lab/vault-key'

describe('siteKey (GB-199 vault login keys)', () => {
  it.each([
    ['https://iproyal.com/', 'IPROYAL_COM'],
    ['https://www.zerobounce.net/', 'ZEROBOUNCE_NET'],
    ['https://www.zerobounce.net/members/signin/', 'ZEROBOUNCE_NET'],
    ['http://dashboard.iproyal.com/login?x=1', 'DASHBOARD_IPROYAL_COM'],
    ['www.github.com', 'GITHUB_COM'],
    ['github.com', 'GITHUB_COM'],
    ['the-internet.herokuapp.com', 'THE_INTERNET_HEROKUAPP_COM'],
    ['Example.COM:8443/path', 'EXAMPLE_COM'],
    ['', ''],
  ])('%s -> %s', (raw, want) => expect(siteKey(raw)).toBe(want))
})
