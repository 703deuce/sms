(function () {
  var SCRIPT = document.currentScript;
  if (!SCRIPT) return;
  var key = SCRIPT.getAttribute('data-transovo-book') || '';
  var mode = (SCRIPT.getAttribute('data-mode') || 'inline').toLowerCase();
  var parts = key.split('/').filter(Boolean);
  if (parts.length < 2) return;
  var src = 'https://transovo.ai/book/' + encodeURIComponent(parts[0]) + '/' + encodeURIComponent(parts[1]) + '?embed=1';
  var origin = 'https://transovo.ai';

  function iframe() {
    var f = document.createElement('iframe');
    f.src = src;
    f.title = 'Book a time';
    f.setAttribute('loading', 'lazy');
    f.style.border = '0';
    f.style.width = '100%';
    f.style.height = '720px';
    f.style.display = 'block';
    f.style.maxWidth = '100%';
    window.addEventListener('message', function (ev) {
      if (!ev || ev.origin !== origin || !ev.data) return;
      if (ev.data.type === 'transovo:book:height' && ev.data.height) {
        f.style.height = Math.max(400, Number(ev.data.height)) + 'px';
      }
    });
    return f;
  }

  function mountInline() {
    var wrap = document.createElement('div');
    wrap.setAttribute('data-transovo-book-embed', key);
    wrap.appendChild(iframe());
    SCRIPT.parentNode.insertBefore(wrap, SCRIPT);
  }

  function openPopup() {
    var overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(11,31,51,.48);z-index:2147483646;display:flex;align-items:center;justify-content:center;padding:24px;';
    var panel = document.createElement('div');
    panel.style.cssText = 'background:#fff;border-radius:16px;width:min(960px,100%);max-height:90vh;overflow:auto;position:relative;';
    var close = document.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Close');
    close.style.cssText = 'position:absolute;top:8px;right:12px;border:0;background:transparent;font-size:24px;cursor:pointer;line-height:1;';
    close.onclick = function () { document.body.removeChild(overlay); };
    overlay.onclick = function (e) { if (e.target === overlay) document.body.removeChild(overlay); };
    panel.appendChild(close);
    panel.appendChild(iframe());
    overlay.appendChild(panel);
    document.body.appendChild(overlay);
  }

  if (mode === 'popup' || mode === 'button') {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = SCRIPT.getAttribute('data-button-text') || 'Book a time';
    btn.style.cssText = 'appearance:none;border:0;border-radius:8px;background:#1652f0;color:#fff;padding:10px 16px;font:600 14px/1.4 system-ui,sans-serif;cursor:pointer;';
    btn.onclick = openPopup;
    SCRIPT.parentNode.insertBefore(btn, SCRIPT);
  } else {
    mountInline();
  }
})();
