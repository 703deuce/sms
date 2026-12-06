/* Transovo review widgets. Embed: <script src="https://transovo.ai/rw.js" data-widget="KEY" async></script>
   Renders inside a shadow root so the host site's CSS can't break it. No tracking, no cookies. */
(function () {
  var scripts = document.querySelectorAll('script[data-widget]')
  var self = document.currentScript
  var origin = (self && self.src ? new URL(self.src) : new URL(location.href)).origin
  var SRC = { google: ['Google', '#4285F4'], facebook: ['Facebook', '#1877F2'], yelp: ['Yelp', '#D32323'], tripadvisor: ['Tripadvisor', '#00AA6C'], trustpilot: ['Trustpilot', '#00B67A'], first_party: ['Verified customer', '#2563eb'] }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] }) }
  function stars(n, size) {
    var out = ''
    for (var i = 1; i <= 5; i++) out += '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8z" fill="' + (i <= Math.round(n || 0) ? '#f59e0b' : '#d6dde6') + '"/></svg>'
    return '<span class="st" role="img" aria-label="' + (n || 0) + ' out of 5 stars">' + out + '</span>'
  }
  function ago(iso) {
    var d = (Date.now() - new Date(iso).getTime()) / 86400000
    if (d < 1) return 'today'; if (d < 2) return 'yesterday'; if (d < 30) return Math.floor(d) + ' days ago'
    if (d < 365) return Math.floor(d / 30) + ' month' + (d < 60 ? '' : 's') + ' ago'; return Math.floor(d / 365) + ' year' + (d < 730 ? '' : 's') + ' ago'
  }
  var CSS = ':host{all:initial;display:block;font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--fg);--fg:#0b1f33;--mut:#5b6b7c;--bd:#e3e8ef;--card:#fff;--bg:transparent;--acc:#2563eb}' +
    ':host(.dark){--fg:#eef3f8;--mut:#9fb0c2;--bd:#22344a;--card:#0f1d2e}' +
    '*{box-sizing:border-box}a{color:inherit}.wrap{background:var(--bg)}.st{display:inline-flex;gap:1px;vertical-align:middle}' +
    '.head{display:flex;align-items:center;gap:12px;margin:0 0 14px}.big{font-size:28px;font-weight:300;letter-spacing:-.02em}.sub{font-size:13px;color:var(--mut)}' +
    '.card{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:10px;box-shadow:0 1px 2px rgba(11,31,51,.05)}' +
    '.who{display:flex;align-items:center;gap:10px}.av{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;color:#fff;font-weight:600;font-size:14px;background:linear-gradient(135deg,#2563eb,#38bdf8 60%,#2dd4bf)}' +
    '.nm{font-size:14px;font-weight:600}.meta{font-size:12px;color:var(--mut)}.src{margin-left:auto;font-size:11px;font-weight:600;color:#fff;border-radius:6px;padding:2px 6px}' +
    '.body{font-size:14px;line-height:1.55;margin:0;display:-webkit-box;-webkit-line-clamp:6;-webkit-box-orient:vertical;overflow:hidden}' +
    '.reply{font-size:12.5px;color:var(--mut);border-left:2px solid var(--bd);padding-left:10px;margin:0}' +
    '.row{display:flex;gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;padding:2px 2px 10px;scrollbar-width:thin}.row .card{flex:0 0 100%;scroll-snap-align:start}' +
    '.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px}.list{display:flex;flex-direction:column;gap:12px;max-width:720px}' +
    '.nav{display:flex;gap:6px;margin-left:auto}.nav button{width:34px;height:34px;border-radius:50%;border:1px solid var(--bd);background:var(--card);color:var(--fg);cursor:pointer;font-size:16px}' +
    '.foot{margin-top:10px;font-size:12px;color:var(--mut);display:flex;gap:6px;flex-wrap:wrap}.foot a{color:var(--acc);text-decoration:none}' +
    '.badge{display:inline-flex;align-items:center;gap:10px;background:var(--card);border:1px solid var(--bd);border-radius:999px;padding:8px 14px 8px 8px;text-decoration:none;box-shadow:0 6px 20px -10px rgba(11,31,51,.35)}' +
    '.badge .g{width:32px;height:32px;border-radius:50%;display:grid;place-items:center;color:#fff;font-weight:700;background:linear-gradient(135deg,#2563eb,#38bdf8 60%,#2dd4bf)}.badge b{font-size:16px}' +
    '.float{position:fixed;left:16px;bottom:16px;z-index:2147483000}.panel{position:absolute;left:0;bottom:56px;width:min(360px,calc(100vw - 32px));max-height:min(520px,70vh);overflow:auto;background:var(--card);border:1px solid var(--bd);border-radius:16px;padding:14px;box-shadow:0 24px 60px -20px rgba(11,31,51,.45)}' +
    '.panel .list{gap:10px}.x{float:right;border:0;background:none;font-size:18px;color:var(--mut);cursor:pointer}button.badge{cursor:pointer;font:inherit;color:inherit}'
  function card(r) {
    var s = SRC[r.source] || [r.source, '#5b6b7c']
    return '<article class="card"><div class="who"><span class="av">' + esc((r.author || 'C').charAt(0)) + '</span><div><div class="nm">' + esc(r.author) + '</div><div class="meta">' + stars(r.rating, 13) + ' · ' + ago(r.posted_at) + '</div></div><span class="src" style="background:' + s[1] + '">' + esc(s[0]) + '</span></div>' +
      (r.body ? '<p class="body">' + esc(r.body) + '</p>' : '') + (r.reply_body ? '<p class="reply"><b>Owner reply:</b> ' + esc(r.reply_body) + '</p>' : '') + '</article>'
  }
  function foot(d) {
    var url = d.business.public_url
    return '<div class="foot">' + (d.filtered ? '<span>Showing selected reviews.</span>' : '') + (url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener">See all ' + d.summary.n + ' reviews</a>' : '') + '<span>· Reviews by Transovo</span></div>'
  }
  function head(d) {
    return '<div class="head"><span class="big">' + (d.summary.avg ? Number(d.summary.avg).toFixed(1) : '–') + '</span><div>' + stars(d.summary.avg, 16) + '<div class="sub">' + d.summary.n + ' reviews · ' + esc(d.business.name) + '</div></div>%NAV%</div>'
  }
  function badge(d, tag) {
    var url = d.business.public_url
    var inner = '<span class="g">★</span><span><b>' + (d.summary.avg ? Number(d.summary.avg).toFixed(1) : '–') + '</b> ' + stars(d.summary.avg, 13) + '<div class="sub">' + d.summary.n + ' reviews</div></span>'
    return tag === 'button' ? '<button type="button" class="badge" aria-expanded="false">' + inner + '</button>' : '<a class="badge" href="' + esc(url || '#') + '" target="_blank" rel="noopener">' + inner + '</a>'
  }
  function render(host, d) {
    var cfg = d.widget.config || {}, kind = d.widget.kind
    if (cfg.theme === 'dark') host.classList.add('dark')
    var root = host.shadowRoot || host.attachShadow({ mode: 'open' })
    var html = '<style>' + CSS + '</style><div class="wrap">'
    var showHead = cfg.show_badge !== false
    if (kind === 'badge') html += badge(d)
    else if (kind === 'floating') html += '<div class="float">' + badge(d, 'button') + '<div class="panel" hidden><button class="x" aria-label="Close">×</button><div class="head"><span class="big">' + (d.summary.avg ? Number(d.summary.avg).toFixed(1) : '–') + '</span>' + stars(d.summary.avg, 16) + '</div><div class="list">' + d.reviews.map(card).join('') + '</div>' + foot(d) + '</div></div>'
    else if (kind === 'carousel') html += (showHead ? head(d).replace('%NAV%', d.reviews.length > 1 ? '<div class="nav"><button aria-label="Previous">‹</button><button aria-label="Next">›</button></div>' : '') : '') + '<div class="row">' + d.reviews.map(card).join('') + '</div>' + foot(d)
    else html += (showHead ? head(d).replace('%NAV%', '') : '') + '<div class="' + (kind === 'grid' ? 'grid' : 'list') + '">' + d.reviews.map(card).join('') + '</div>' + foot(d)
    root.innerHTML = html + '</div>'
    var row = root.querySelector('.row'), nav = root.querySelectorAll('.nav button')
    if (row && nav.length) {
      // One card per view, paged by the visible width: with 300px cards in a row wider
      // than one card, scrolling by a card width never changed the visible set (both
      // cards already fit, so Next only shifted them a few pixels). Index-based paging
      // by the row's own width always swaps the card in view, and the buttons disable
      // at the ends.
      var cards = row.querySelectorAll('.card'), idx = 0
      var go = function (i) {
        idx = Math.max(0, Math.min(cards.length - 1, i))
        row.scrollTo({ left: idx * row.clientWidth, behavior: 'smooth' })
        nav[0].disabled = idx === 0; nav[1].disabled = idx >= cards.length - 1
        nav[0].style.opacity = idx === 0 ? '0.4' : '1'; nav[1].style.opacity = idx >= cards.length - 1 ? '0.4' : '1'
      }
      nav[0].onclick = function () { go(idx - 1) }; nav[1].onclick = function () { go(idx + 1) }; go(0)
    }
    var fb = root.querySelector('.float .badge'), panel = root.querySelector('.panel')
    if (fb && panel) {
      var toggle = function () { panel.hidden = !panel.hidden; fb.setAttribute('aria-expanded', String(!panel.hidden)) }
      fb.onclick = toggle; root.querySelector('.x').onclick = toggle
    }
  }
  Array.prototype.forEach.call(scripts, function (s) {
    if (s.__rv) return; s.__rv = 1
    var key = s.getAttribute('data-widget'); if (!/^[A-Za-z0-9_-]{1,64}$/.test(key || '')) return
    var host = document.createElement('div'); host.className = 'transovo-reviews'
    s.parentNode.insertBefore(host, s.nextSibling)
    var v = s.getAttribute('data-v')
    // Previews from the Widgets tab carry data-preview="1" and must not count as real views.
    // The version cache-buster rides along: preview used to drop ?v=, so a rating/source
    // change in the tab kept showing the cached widget (up to 5 minutes) in the preview.
    var preview = s.getAttribute('data-preview') === '1'
    var qs = []
    if (preview) qs.push('preview=1')
    if (v) qs.push('v=' + encodeURIComponent(v))
    fetch(origin + '/api/rv/widget/' + key + (qs.length ? '?' + qs.join('&') : '')).then(function (r) { return r.ok ? r.json() : null }).then(function (d) { if (d) render(host, d) }).catch(function () {})
  })
})()
