/** Vault key helpers shared by the Vault route and its tests. */

/** Customer-typed label -> the store's key shape (same rule as vaultd.norm). */
export function normKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')
}

/**
 * GB-199: a login's website -> its canonical site key. Customers paste URLs ("https://www.zerobounce.net/members/signin/"),
 * and the old normKey turned those into HTTPS_WWW_ZEROBOUNCE_NET, which the sign-in flow could never match to
 * app.zerobounce.net. Keep only the host, drop "www.", then key it: ZEROBOUNCE_NET. The sign-in flow (iae-session-host.py
 * canon_key) applies the same rule and also accepts legacy URL-shaped keys, so a login for X_COM works on any *.x.com.
 */
export function siteKey(raw: string): string {
  let s = raw.trim().toLowerCase()
  if (!s) return ''
  if (/[./:]/.test(s)) {
    try {
      s = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(s) ? s : `https://${s}`).hostname
    } catch {
      s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').split(/[/?#:]/)[0]
    }
  }
  let k = normKey(s)
  k = k.replace(/^HTTPS?_/, '')
  return k.replace(/^WWW_/, '')
}

