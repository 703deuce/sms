/*! Transovo call tracking snippet. Swaps the business phone number for the number assigned to this visit. */
(function () {
  'use strict'
  var w = window
  var d = document
  if (w.TransovoCT && w.TransovoCT.started) return

  var CLICK_KEYS = ['gclid', 'gbraid', 'wbraid', 'fbclid', 'msclkid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'keyword']
  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1, INPUT: 1, SELECT: 1, OPTION: 1, CODE: 1, PRE: 1, TEMPLATE: 1 }
  var STORE = 'transovo_ct'

  // ---- pure helpers (also exposed for tests) ----
  function digits(s) { return String(s || '').replace(/\D/g, '') }

  /** Write `to` (E.164) in the same shape as `sample` ("(703) 555-0142", "703.555.0142", "+1 703-555-0142", ...). */
  function formatLike(to, sample) {
    var nd = digits(to)
    if (digits(sample).length === 10 && nd.length === 11 && nd.charAt(0) === '1') nd = nd.slice(1)
    var i = 0
    var out = ''
    for (var k = 0; k < sample.length; k++) {
      var ch = sample.charAt(k)
      if (/\d/.test(ch)) out += i < nd.length ? nd.charAt(i++) : ch
      else out += ch
    }
    return out
  }

  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }

  /** One regex that finds any of the formats (longest first), not glued to other digits. */
  function buildMatcher(formats) {
    var f = formats.slice().sort(function (a, b) { return b.length - a.length }).map(esc)
    if (!f.length) return null
    return new RegExp('(^|[^\\d])(' + f.join('|') + ')(?!\\d)', 'g')
  }

  function swapText(text, rules) {
    var out = text
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i]
      out = out.replace(r.re, function (m, pre, hit) { return pre + formatLike(r.to, hit) })
    }
    return out
  }

  function swapHref(href, rules) {
    if (!/^tel:/i.test(href)) return href
    var dd = digits(href)
    for (var i = 0; i < rules.length; i++) {
      var fd = digits(rules[i].from)
      if (dd === fd || (dd.length === 10 && '1' + dd === fd)) {
        var plus = /^tel:\s*\+/i.test(href)
        var t = digits(rules[i].to)
        return 'tel:' + (plus || dd.length === 11 ? '+' + t : t.slice(-10))
      }
    }
    return href
  }

  function makeRules(swap, to) {
    var rules = []
    for (var i = 0; i < (swap || []).length; i++) {
      var s = swap[i]
      var re = buildMatcher(s.formats || [])
      if (re) rules.push({ re: re, from: s.from, to: to })
    }
    return rules
  }

  // ---- DOM swap (event driven: once on load, then only for nodes the page adds) ----
  var rules = []
  function walk(root) {
    if (!rules.length || !root) return
    if (root.nodeType === 3) return textNode(root)
    if (root.nodeType !== 1 || SKIP_TAGS[root.tagName]) return
    if (root.tagName === 'A') anchor(root)
    var links = root.querySelectorAll ? root.querySelectorAll('a[href^="tel:" i]') : []
    for (var i = 0; i < links.length; i++) anchor(links[i])
    var tw = d.createTreeWalker(root, 4, {
      acceptNode: function (n) {
        var p = n.parentNode
        return p && SKIP_TAGS[p.tagName] ? 2 : 1
      },
    })
    var n
    var nodes = []
    while ((n = tw.nextNode())) nodes.push(n)
    for (var j = 0; j < nodes.length; j++) textNode(nodes[j])
  }
  function textNode(n) {
    var v = n.nodeValue
    if (!v || v.length < 7) return
    var nv = swapText(v, rules)
    if (nv !== v) n.nodeValue = nv
  }
  function anchor(a) {
    var h = a.getAttribute('href')
    if (!h) return
    var nh = swapHref(h, rules)
    if (nh !== h) a.setAttribute('href', nh)
  }

  var pending = []
  var scheduled = false
  function flush() {
    scheduled = false
    var batch = pending
    pending = []
    for (var i = 0; i < batch.length; i++) walk(batch[i])
  }
  function observe() {
    if (!w.MutationObserver) return
    new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i]
        if (m.type === 'childList') for (var j = 0; j < m.addedNodes.length; j++) pending.push(m.addedNodes[j])
        else if (m.type === 'characterData') pending.push(m.target)
      }
      if (pending.length && !scheduled) {
        scheduled = true
        ;(w.requestAnimationFrame || w.setTimeout)(flush)
      }
    }).observe(d.documentElement, { childList: true, subtree: true, characterData: true })
  }

  function apply(tr) {
    if (!tr || !tr.number || !tr.swap) return
    rules = makeRules(tr.swap, tr.number)
    if (d.body) walk(d.body)
    else d.addEventListener('DOMContentLoaded', function () { walk(d.body) })
  }

  // ---- storage ----
  function load() {
    try { return JSON.parse(w.localStorage.getItem(STORE) || 'null') || {} } catch (e) { return {} }
  }
  function save(o) {
    try { w.localStorage.setItem(STORE, JSON.stringify(o)) } catch (e) { /* storage blocked */ }
  }

  // ---- network ----
  var script = d.currentScript || d.querySelector('script[data-key][src*="t.js"]')
  var KEY = script && script.getAttribute('data-key')
  var BASE = script && script.src ? new URL(script.src).origin : ''

  function post(path, body) {
    return w.fetch(BASE + '/api/ct/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify(body),
      keepalive: true,
      credentials: 'omit',
    }).then(function (r) { return r.json().then(function (j) { return r.ok ? j : Promise.reject(j) }) })
  }

  var state = load()
  var current = null

  function params() {
    var out = {}
    try {
      var sp = new URLSearchParams(w.location.search)
      CLICK_KEYS.forEach(function (k) { var v = sp.get(k); if (v) out[k] = v })
    } catch (e) { /* old browser */ }
    return out
  }

  function track() {
    var p = params()
    // show the cached number straight away for this visit (no flash of the real number on repeat page views)
    if (state.tracking && state.expires && state.expires > Date.now() && !p.gclid && !p.fbclid) { current = state.tracking; apply(current) }
    post('session', {
      key: KEY,
      visitor_id: state.visitor_id,
      params: p,
      first_touch: state.first_touch,
      referrer: d.referrer || '',
      landing_page: w.location.href,
    }).then(function (tr) {
      current = tr
      state.visitor_id = tr.visitor_id
      state.session_id = tr.session_id
      state.tracking = { number: tr.number, swap: tr.swap, mode: tr.mode, channel: tr.channel }
      state.expires = Date.now() + (tr.lease_s || 1800) * 1000
      if (!state.first_touch) state.first_touch = { channel: tr.channel, landing_page: w.location.pathname, referrer: d.referrer || '', at: new Date().toISOString() }
      save(state)
      apply(tr)
      w.TransovoCT.number = tr.number
      w.TransovoCT.channel = tr.channel
      d.dispatchEvent(new CustomEvent('transovo:tracking', { detail: { number: tr.number, channel: tr.channel, mode: tr.mode } }))
    }).catch(function () { /* the business number stays as it is on the page */ })
  }

  // Extend the lease when a tab comes back to the foreground (event, not a timer).
  function onVisible() {
    if (d.visibilityState !== 'visible' || !state.session_id) return
    if (state.expires && state.expires - Date.now() > 900 * 1000) return
    post('lease', { key: KEY, session_id: state.session_id }).then(function (tr) {
      state.expires = Date.now() + (tr.lease_s || 1800) * 1000
      if (tr.number && current && tr.number !== current.number) { current = tr; state.tracking = { number: tr.number, swap: tr.swap, mode: tr.mode, channel: tr.channel }; apply(tr) }
      save(state)
    }).catch(function () {})
  }

  // ---- forms ----
  var SKIP_FIELD = /pass|card|cvv|cvc|ssn|secret|token|pwd|iban|csrf|nonce/i
  function onSubmit(ev) {
    try {
      var f = ev.target
      if (!f || f.tagName !== 'FORM' || f.hasAttribute('data-ct-ignore')) return
      var fields = {}
      var els = f.elements
      for (var i = 0; i < els.length; i++) {
        var e = els[i]
        var name = e.name || e.id
        if (!name || e.disabled || SKIP_FIELD.test(name) || SKIP_FIELD.test(e.autocomplete || '')) continue
        var t = (e.type || '').toLowerCase()
        if (t === 'password' || t === 'hidden' || t === 'file' || t === 'submit' || t === 'button' || t === 'reset') continue
        if ((t === 'checkbox' || t === 'radio') && !e.checked) continue
        if (typeof e.value === 'string' && e.value.trim()) fields[name] = e.value.trim().slice(0, 500)
      }
      if (!Object.keys(fields).length) return
      post('form', { key: KEY, session_id: state.session_id, page: w.location.href, form_name: f.getAttribute('name') || f.id || '', fields: fields }).catch(function () {})
    } catch (e) { /* never block the visitor's submit */ }
  }

  w.TransovoCT = { started: !!KEY, number: null, channel: null, _t: { formatLike: formatLike, swapText: swapText, swapHref: swapHref, makeRules: makeRules, buildMatcher: buildMatcher } }
  if (!KEY || !w.fetch) return
  try {
    observe()
    track()
    d.addEventListener('visibilitychange', onVisible)
    d.addEventListener('submit', onSubmit, true)
  } catch (e) { /* do nothing: the page works without tracking */ }
})()
