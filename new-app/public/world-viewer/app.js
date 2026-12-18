import { VillageScene } from "./scene.js";

const API_BASE = window.__WORLD_API_BASE__
  || (window.location.pathname.startsWith("/world-viewer") ? "/api/world" : "../world");

const DESKTOP_BP = 960;

const state = {
  villageTime: null,
  sharedGoal: null,
  inhabitants: [],
  inhabitantDetails: new Map(),
  board: [],
  activities: [],
  channelMessages: [],
  liveMoves: [],
  expandedFeedIds: new Set(),
  newspaperLatest: null,
  newspaperIssues: [],
  ledgerBalances: [],
  ledgerEntries: [],
  activeDrawer: null, // 'feed' | 'profile' | 'chronicle' | 'board' | null
  selectedId: null,
  labelEls: new Map(),
};

const els = {
  canvas: document.getElementById("world-canvas"),
  connectorsLayer: document.getElementById("connectors-layer"),
  labelsLayer: document.getElementById("labels-layer"),
  ssePill: document.getElementById("sse-pill"),
  sseLabel: document.getElementById("sse-label"),
  timePill: document.getElementById("time-pill"),
  goalPill: document.getElementById("goal-pill"),
  goalLabel: document.getElementById("goal-label"),
  dockWrap: document.getElementById("dock-wrap"),
  dock: document.getElementById("inhabitant-dock"),
  mobileFeedFab: document.getElementById("mobile-feed-fab"),
  drawer: document.getElementById("drawer"),
  drawerBack: document.getElementById("drawer-back"),
  drawerTitle: document.getElementById("drawer-title"),
  drawerSubtitle: document.getElementById("drawer-subtitle"),
  drawerTabs: document.getElementById("drawer-tabs"),
  drawerSwitcher: document.getElementById("drawer-switcher"),
  drawerBody: document.getElementById("drawer-body"),
  drawerClose: document.getElementById("drawer-close"),
  loadingToast: document.getElementById("loading-toast"),
};

function isDesktop() {
  return window.innerWidth >= DESKTOP_BP;
}

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtShortTime(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  } catch {
    return "";
  }
}

function fmtRelativeAge(iso) {
  if (!iso) return "";
  try {
    const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diffSec < 45) return "just now";
    const m = Math.floor(diffSec / 60);
    if (m < 60) return m + "m ago";
    const h = Math.floor(m / 60);
    if (h < 24) return h + "h ago";
    return Math.floor(h / 24) + "d ago";
  } catch {
    return "";
  }
}

function statusLabel(s) {
  if (s === "sleeping") return "Sleeping";
  if (s === "awake_working") return "Working";
  if (s === "awake_fun") return "Unwinding";
  return "Social";
}

function getInhabitant(id) {
  if (!id) return null;
  const key = String(id).toLowerCase();
  return state.inhabitants.find((x) => x.id === key) || null;
}

function actorChipHtml(id, fallbackName) {
  const inh = getInhabitant(id);
  const name = inh?.name || fallbackName || id || "Village";
  const color = inh?.accent_color || "#64748B";
  if (!inh) {
    return `<span class="actor-chip"><span class="actor-dot" style="background:${esc(color)}"></span>${esc(name)}</span>`;
  }
  return `<button class="actor-chip" data-open-profile="${esc(inh.id)}" type="button"><span class="actor-dot" style="background:${esc(color)}"></span>${esc(name)}</button>`;
}

function renderMarkdownLite(md) {
  if (!md) return "<p>No issue published yet.</p>";
  const lines = String(md).split("\n");
  let html = "";
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const linked = esc(line)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    if (line.startsWith("### ")) html += `<h3>${linked.slice(4)}</h3>`;
    else if (line.startsWith("## ")) html += `<h2>${linked.slice(3)}</h2>`;
    else if (line.startsWith("# ")) html += `<h2>${linked.slice(2)}</h2>`;
    else if (line.startsWith("- ") || line.startsWith("* ")) html += `<p>• ${linked.slice(2)}</p>`;
    else html += `<p>${linked}</p>`;
  }
  return html;
}

const village = new VillageScene(els.canvas, {
  onSelectInhabitant: (id) => openInhabitantProfile(id, true),
});

function updateTopBar() {
  if (state.villageTime) {
    els.timePill.textContent = state.villageTime.formatted || "Village Time";
    village.setVillageHour(state.villageTime.hour);
  }
  if (state.sharedGoal) {
    els.goalLabel.textContent = `Goal ${state.sharedGoal.current}/${state.sharedGoal.target}`;
  }
}

function syncLayoutChrome() {
  const open = Boolean(state.activeDrawer);
  els.dockWrap.classList.toggle("drawer-open", open && isDesktop());
  els.mobileFeedFab.classList.toggle("hidden", open);
}

function renderDock() {
  els.dock.innerHTML = state.inhabitants
    .map((inh) => {
      const selected = state.selectedId === inh.id && state.activeDrawer === "profile";
      const act = inh.activity_state || "awake_social";
      const mbti = inh.casting?.mbti || "";
      const energy = inh.vitals?.energy_pct ?? 100;
      return `
        <button class="dock-item ${selected ? "selected" : ""}" data-id="${esc(inh.id)}" type="button">
          <span class="dock-avatar" style="background:${esc(inh.accent_color || "#3B82F6")}">
            ${esc((inh.name || "?")[0])}
            <span class="dock-status-dot status-${esc(act)}" title="${esc(statusLabel(act))}"></span>
          </span>
          <span class="dock-meta">
            <span class="dock-name">${esc(inh.name)}</span>
            <span class="dock-sub">${esc(mbti)} · ${esc(statusLabel(act))} · ${energy}%</span>
          </span>
        </button>
      `;
    })
    .join("");

  for (const btn of els.dock.querySelectorAll(".dock-item")) {
    btn.addEventListener("click", () => openInhabitantProfile(btn.dataset.id, true));
  }
}

function syncLabels() {
  for (const inh of state.inhabitants) {
    let el = state.labelEls.get(inh.id);
    if (!el) {
      el = document.createElement("div");
      el.className = "cube-label";
      el.addEventListener("click", () => openInhabitantProfile(inh.id, true));
      els.labelsLayer.appendChild(el);
      state.labelEls.set(inh.id, el);
    }
    const act = inh.activity_state || "awake_social";
    const rawSpeech = act === "sleeping"
      ? "Zzz… sleeping at home"
      : (inh.speech_bubble || inh.current_activity || "").replace(/\s+/g, " ").trim();
    const speech = rawSpeech.length > 96 ? rawSpeech.slice(0, 95).trimEnd() + "…" : rawSpeech;
    el.innerHTML = `
      ${speech ? `<div class="cube-speech">${esc(speech)}</div>` : ""}
      <div class="cube-nametag">
        <span class="swatch" style="background:${esc(inh.accent_color || "#3B82F6")}"></span>
        <span>${esc(inh.name)}</span>
        <span class="state-tag">${esc(statusLabel(act))}</span>
      </div>
    `;
  }
}

// 2D Screen-Space AABB Bubble De-Overlap Solver + Subtle Connector Stems
function updateLabelPositions() {
  const w = els.canvas.clientWidth || window.innerWidth;
  const h = els.canvas.clientHeight || window.innerHeight;
  const drawerVisible = !els.drawer.classList.contains("hidden");
  const desktop = w >= DESKTOP_BP;

  const leftBound = 10;
  const rightBound = desktop && drawerVisible ? Math.max(240, w - 422) : w - 10;
  const topBound = desktop ? 114 : 104;
  const bottomBound = h - (desktop ? 84 : 132);
  const GAP = 10;

  const items = [];
  for (const inh of state.inhabitants) {
    const el = state.labelEls.get(inh.id);
    if (!el) continue;
    const pt = village.getScreenPosition(inh.id);
    if (!pt || pt.x < -80 || pt.x > w + 80 || pt.y < 30 || pt.y > h + 80) {
      el.style.opacity = "0";
      el.style.pointerEvents = "none";
      continue;
    }
    const bw = el.offsetWidth || 190;
    const bh = el.offsetHeight || 68;
    const halfW = bw / 2;
    const clampedX = Math.min(Math.max(pt.x, leftBound + halfW), Math.max(leftBound + halfW, rightBound - halfW));
    const clampedY = Math.min(Math.max(pt.y, topBound + bh), Math.max(topBound + bh, bottomBound));
    items.push({
      id: inh.id,
      el,
      anchorX: pt.x,
      anchorY: pt.y,
      x: clampedX,
      y: clampedY,
      w: bw,
      h: bh,
      halfW,
    });
  }

  // Sort top-to-bottom for deterministic stacking
  items.sort((a, b) => a.y - b.y || a.x - b.x);

  // Iterative AABB de-overlap (14 passes)
  for (let pass = 0; pass < 14; pass++) {
    let anyOverlap = false;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        const ax1 = a.x - a.halfW, ax2 = a.x + a.halfW, ay1 = a.y - a.h, ay2 = a.y;
        const bx1 = b.x - b.halfW, bx2 = b.x + b.halfW, by1 = b.y - b.h, by2 = b.y;
        const ox = Math.min(ax2, bx2) - Math.max(ax1, bx1) + GAP;
        const oy = Math.min(ay2, by2) - Math.max(ay1, by1) + GAP;
        if (ox > 0 && oy > 0) {
          anyOverlap = true;
          if (oy <= ox * 0.85) {
            // Separate vertically: nudge upper bubble up, lower bubble down
            const shift = oy * 0.52;
            a.y -= shift;
            b.y += shift;
          } else {
            // Separate horizontally
            const dir = a.x <= b.x ? 1 : -1;
            const shift = ox * 0.52;
            a.x -= dir * shift;
            b.x += dir * shift;
          }
        }
      }
    }
    // Clamp inside safe viewport bounds after each pass
    for (const it of items) {
      const minX = leftBound + it.halfW;
      const maxX = Math.max(minX, rightBound - it.halfW);
      const minY = topBound + it.h;
      const maxY = Math.max(minY, bottomBound);
      it.x = Math.min(Math.max(it.x, minX), maxX);
      it.y = Math.min(Math.max(it.y, minY), maxY);
    }
    if (!anyOverlap) break;
  }

  let svgHtml = "";
  for (const it of items) {
    it.el.style.opacity = "1";
    it.el.style.pointerEvents = "auto";
    it.el.style.left = `${it.x.toFixed(1)}px`;
    it.el.style.top = `${it.y.toFixed(1)}px`;

    const dist = Math.hypot(it.x - it.anchorX, it.y - it.anchorY);
    if (dist > 10 && it.anchorX >= 0 && it.anchorX <= rightBound + 40 && it.anchorY >= 0 && it.anchorY <= h) {
      svgHtml += `<line x1="${it.x.toFixed(1)}" y1="${it.y.toFixed(1)}" x2="${it.anchorX.toFixed(1)}" y2="${it.anchorY.toFixed(1)}" stroke="rgba(15,23,42,0.22)" stroke-width="1.25" stroke-dasharray="3 3" />`;
      svgHtml += `<circle cx="${it.anchorX.toFixed(1)}" cy="${it.anchorY.toFixed(1)}" r="2.8" fill="rgba(37,99,235,0.55)" />`;
    }
  }
  if (els.connectorsLayer) {
    els.connectorsLayer.innerHTML = svgHtml;
  }
}

function setActiveTabButtons(name) {
  for (const b of document.querySelectorAll(".tab-btn, .dtab-btn")) {
    b.classList.toggle("active", b.dataset.drawer === name);
  }
}

function closeDrawer() {
  state.activeDrawer = null;
  els.drawer.classList.add("hidden");
  setActiveTabButtons(null);
  syncLayoutChrome();
  renderDock();
}

function renderProfileSwitcher() {
  els.drawerSwitcher.innerHTML = state.inhabitants
    .map((inh) => `
      <button class="switch-pill ${inh.id === state.selectedId ? "active" : ""}" data-id="${esc(inh.id)}" type="button">
        <span class="switch-dot" style="background:${esc(inh.accent_color || "#3B82F6")}"></span>
        ${esc(inh.name)}
      </button>
    `)
    .join("");
  for (const btn of els.drawerSwitcher.querySelectorAll(".switch-pill")) {
    btn.addEventListener("click", () => openInhabitantProfile(btn.dataset.id, true));
  }
}

async function openInhabitantProfile(id, focusCamera = false) {
  state.selectedId = id;
  state.activeDrawer = "profile";
  setActiveTabButtons(null);
  els.drawer.classList.remove("hidden");
  els.drawerBack.classList.remove("hidden");
  els.drawerTabs.classList.add("hidden");
  els.drawerSwitcher.classList.remove("hidden");
  syncLayoutChrome();
  if (focusCamera) {
    village.focusInhabitant(id);
    for (const c of document.querySelectorAll(".cam-btn")) c.classList.remove("active");
  }
  renderDock();
  renderProfileSwitcher();
  renderProfileDrawer();

  try {
    const res = await fetch(`${API_BASE}/inhabitants/${encodeURIComponent(id)}`);
    if (res.ok) {
      const detail = await res.json();
      state.inhabitantDetails.set(id, detail);
      if (state.activeDrawer === "profile" && state.selectedId === id) {
        renderProfileDrawer();
      }
    }
  } catch {}
}

function renderProfileDrawer() {
  const inh = state.inhabitants.find((x) => x.id === state.selectedId);
  if (!inh) return;
  const detail = state.inhabitantDetails.get(inh.id);
  const v = inh.vitals || { energy_pct: 100, nourishment_pct: 80, reputation: 70, hours_awake: 0, sleep_hours_last_24h: 0 };
  const tier = inh.daily_tier_usage || {};
  const g1Left = Math.max(0, (tier.tier1_gear1_cap || 50) - (tier.tier1_gear1_used || 0));
  const g2Left = Math.max(0, (tier.tier2_gear2_cap || 4) - (tier.tier2_gear2_used || 0));
  const rec = inh.demonstrated_record || {};
  const cast = inh.casting || {};

  els.drawerTitle.textContent = inh.name;
  els.drawerSubtitle.textContent = `${statusLabel(inh.activity_state)} · ${inh.location?.zone_label || inh.location?.zone || "Village"} · ${inh.credits ?? 0} credits`;

  const skills = detail?.skills || rec.verified_skills || [];
  const artifacts = detail?.artifacts || [];
  const journals = detail?.journals || [];
  const reflections = (detail?.memory_stream || []).filter((m) => m.kind === "reflection").slice(0, 4);

  const sleepNote = inh.activity_state === "sleeping" && inh.sleep_until
    ? `Sleeping at home until ${fmtShortTime(inh.sleep_until)} (0 tokens burned)`
    : `Awake ${v.hours_awake ?? 0}h / 18h cap · Slept ${v.sleep_hours_last_24h ?? 0}h in last 24h (6–8h required)`;

  els.drawerBody.innerHTML = `
    <section class="card">
      <div class="card-title">
        <span>Real-Life Simulation Vitals</span>
        <span class="chip">${esc(statusLabel(inh.activity_state))}</span>
      </div>
      <div class="vital-row">
        <div class="vital-head"><span>Energy</span><span>${v.energy_pct ?? 100}%</span></div>
        <div class="vital-bar"><div class="vital-fill fill-energy" style="width:${v.energy_pct ?? 100}%"></div></div>
      </div>
      <div class="vital-row">
        <div class="vital-head"><span>Nourishment</span><span>${v.nourishment_pct ?? 80}%</span></div>
        <div class="vital-bar"><div class="vital-fill fill-nourish" style="width:${v.nourishment_pct ?? 80}%"></div></div>
      </div>
      <div class="vital-row">
        <div class="vital-head"><span>Reputation / Trust</span><span>${v.reputation ?? 70} / 100</span></div>
        <div class="vital-bar"><div class="vital-fill fill-rep" style="width:${v.reputation ?? 70}%"></div></div>
      </div>
      <div class="disclaimer-note" style="margin:10px 0 0">${esc(sleepNote)}</div>
    </section>

    <section class="card">
      <div class="card-title">
        <span>1. Casting Badge</span>
        <span class="chip chip-accent">${esc(cast.mbti || "MBTI")} · ${esc(cast.mbti_archetype || "")}</span>
      </div>
      <div class="disclaimer-note">
        Starting temperament only — never a fixed job title or ceiling. Inhabitants freely evolve their own skills and roles.
      </div>
      <div class="chip-row">
        ${(cast.temperament_traits || []).map((t) => `<span class="chip">${esc(t)}</span>`).join("")}
      </div>
      <p style="margin:8px 0 0;font-size:12.5px;line-height:1.45;color:var(--text-secondary)">${esc(cast.temperament || "")}</p>
    </section>

    <section class="card">
      <div class="card-title">
        <span>2. Demonstrated Record</span>
        <span class="chip chip-green">${inh.credits ?? 0} credits</span>
      </div>
      <div class="stat-grid">
        <div class="stat-box"><div class="stat-label">Gear-1 Turns Left</div><div class="stat-val">${g1Left} / ${tier.tier1_gear1_cap || 50}</div></div>
        <div class="stat-box"><div class="stat-label">Gear-2 Builds Left</div><div class="stat-val">${g2Left} / ${tier.tier2_gear2_cap || 4}</div></div>
        <div class="stat-box"><div class="stat-label">Verified Skills</div><div class="stat-val">${skills.length}</div></div>
        <div class="stat-box"><div class="stat-label">Verified Artifacts</div><div class="stat-val">${rec.verified_artifacts ?? artifacts.length}</div></div>
      </div>
      ${skills.length ? `<div class="card-title" style="margin-top:10px"><span>Verified Skills</span></div><div class="chip-row">${skills.map((s) => `<span class="chip chip-green">✓ ${esc(s.name || s.slug)}</span>`).join("")}</div>` : ""}
      ${artifacts.length ? `<div class="card-title" style="margin-top:10px"><span>Verified Artifacts</span></div><div class="item-list">${artifacts.slice(0, 4).map((a) => `<div class="list-item"><div class="list-item-head"><span>${esc(a.filename)}</span><span class="chip chip-green">Verified</span></div><p>${esc((a.summary || a.title || "").slice(0, 150))}</p></div>`).join("")}</div>` : ""}
      ${reflections.length ? `<div class="card-title" style="margin-top:12px"><span>Cited Reflections</span></div><div class="item-list">${reflections.map((r) => `<div class="list-item"><div class="list-item-head"><span>Reflection</span><span class="list-item-time">${fmtShortTime(r.created_at)}</span></div><p>${esc(r.content)}</p></div>`).join("")}</div>` : ""}
      ${journals.length ? `<div class="card-title" style="margin-top:12px"><span>Recent Journal Entries</span></div><div class="item-list">${journals.slice(0, 3).map((j) => `<div class="list-item"><div class="list-item-head"><span>${esc(j.title)}</span><span class="list-item-time">${fmtShortTime(j.created_at)}</span></div><p>${esc((j.excerpt || "").slice(0, 180))}</p></div>`).join("")}</div>` : ""}
    </section>
  `;
}

// Build unified chronological Spectator Live Feed (Dialogue quotes + Channel posts + Builds/Skills/Moves/Trades)
function buildUnifiedFeed() {
  const items = [];
  const seenChannelMsgIds = new Set();

  for (const a of state.activities) {
    const p = a.payload || {};
    const type = a.event_type || "activity";
    if (type === "channel_post" && p.id != null) {
      seenChannelMsgIds.add(String(p.id));
    }
    if (type === "direct_message") {
      items.push({
        key: `act-${a.id}`,
        kind: "dialogue",
        category: "Dialogue",
        catClass: "cat-dialogue",
        fromId: p.from_id || a.inhabitant_id,
        toId: p.to_id || null,
        quote: p.content || a.summary || "",
        title: "",
        summary: "",
        createdAt: a.created_at || p.created_at,
      });
    } else if (type === "channel_post") {
      const ch = p.channel || "town-square";
      items.push({
        key: `act-${a.id}`,
        kind: "channel",
        category: `#${ch}`,
        catClass: "cat-channel",
        fromId: p.author_id || a.inhabitant_id,
        toId: null,
        quote: p.content || a.summary || "",
        title: "",
        summary: "",
        createdAt: a.created_at || p.created_at,
      });
    } else if (type === "artifact_created" || type === "skill_saved") {
      items.push({
        key: `act-${a.id}`,
        kind: "build",
        category: type === "skill_saved" ? "Skill" : "Build",
        catClass: "cat-build",
        fromId: a.inhabitant_id,
        toId: null,
        quote: "",
        title: a.title || (type === "skill_saved" ? "Learned a new skill" : "Built an artifact"),
        summary: a.summary || "",
        createdAt: a.created_at,
      });
    } else if (type === "credits_transfer") {
      items.push({
        key: `act-${a.id}`,
        kind: "trade",
        category: "Trade",
        catClass: "cat-trade",
        fromId: p.from_id || a.inhabitant_id,
        toId: p.to_id || null,
        quote: "",
        title: a.title || "Credits transfer",
        summary: a.summary || p.reason || "",
        createdAt: a.created_at,
      });
    } else {
      const catMap = {
        journal_written: "Journal",
        reflection_created: "Reflection",
        newspaper_published: "Chronicle",
      };
      items.push({
        key: `act-${a.id}`,
        kind: "activity",
        category: catMap[type] || "Update",
        catClass: "",
        fromId: a.inhabitant_id,
        toId: null,
        quote: "",
        title: a.title || type.replace(/_/g, " "),
        summary: a.summary || "",
        createdAt: a.created_at,
      });
    }
  }

  for (const m of state.channelMessages) {
    if (m.id != null && seenChannelMsgIds.has(String(m.id))) continue;
    items.push({
      key: `ch-${m.id || m.created_at}`,
      kind: "channel",
      category: `#${m.channel || "town-square"}`,
      catClass: "cat-channel",
      fromId: m.author_id,
      toId: null,
      quote: m.content || "",
      title: "",
      summary: "",
      createdAt: m.created_at,
    });
  }

  for (const mv of state.liveMoves) {
    items.push(mv);
  }

  items.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  return items.slice(0, 60);
}

function renderFeedDrawer() {
  els.drawerTitle.textContent = "Live Village Feed";
  els.drawerSubtitle.textContent = "Real-time dialogue, builds & village events · click any name to inspect";

  const items = buildUnifiedFeed();
  if (!items.length) {
    els.drawerBody.innerHTML = `<section class="card"><p class="feed-summary">Waiting for village activity…</p></section>`;
    return;
  }

  els.drawerBody.innerHTML = items.map((it) => {
    const exact = fmtShortTime(it.createdAt);
    const rel = fmtRelativeAge(it.createdAt);
    const timeStr = exact && rel ? `${exact} · ${rel}` : (exact || rel);
    const cardClass = it.kind === "dialogue" ? "feed-dialogue" : it.kind === "channel" ? "feed-channel" : it.kind === "build" ? "feed-build" : "";

    const rawText = it.quote || it.summary || "";
    const isLong = rawText.length > 260;
    const expanded = state.expandedFeedIds.has(it.key);
    const shownText = isLong && !expanded ? rawText.slice(0, 258).trimEnd() + "…" : rawText;

    return `
      <article class="feed-card ${cardClass}">
        <div class="feed-meta">
          <div class="feed-actors">
            ${actorChipHtml(it.fromId)}
            ${it.toId ? `<span class="actor-arrow">→</span>${actorChipHtml(it.toId)}` : ""}
          </div>
          <div class="feed-right">
            <span class="feed-cat ${it.catClass}">${esc(it.category)}</span>
            <span class="feed-time">${esc(timeStr)}</span>
          </div>
        </div>
        ${it.title ? `<h3 class="feed-title">${esc(it.title)}</h3>` : ""}
        ${it.quote ? `<blockquote class="feed-quote">“${esc(shownText)}”</blockquote>` : (shownText ? `<p class="feed-summary">${esc(shownText)}</p>` : "")}
        ${isLong ? `<button class="feed-expand" data-expand="${esc(it.key)}" type="button">${expanded ? "Show less" : "Read full message"}</button>` : ""}
      </article>
    `;
  }).join("");

  for (const btn of els.drawerBody.querySelectorAll("[data-open-profile]")) {
    btn.addEventListener("click", () => openInhabitantProfile(btn.dataset.openProfile, true));
  }
  for (const btn of els.drawerBody.querySelectorAll("[data-expand]")) {
    btn.addEventListener("click", () => {
      const k = btn.dataset.expand;
      if (state.expandedFeedIds.has(k)) state.expandedFeedIds.delete(k);
      else state.expandedFeedIds.add(k);
      renderFeedDrawer();
    });
  }
}

function renderChronicleDrawer() {
  const issue = state.newspaperLatest || state.newspaperIssues[0];
  els.drawerTitle.textContent = "The Transovo Chronicle";
  els.drawerSubtitle.textContent = issue
    ? `Issue #${issue.issue_number} · ${issue.issue_date} · Edited by ${issue.editor_id}`
    : "Village Desk & Outside World Brief";

  els.drawerBody.innerHTML = issue ? `
    <section class="card">
      <div class="card-title">
        <span>Issue #${issue.issue_number}</span>
        <span class="chip chip-accent">${esc(issue.issue_date)}</span>
      </div>
      <h3 style="margin:0 0 10px;font-size:15px;line-height:1.3">${esc(issue.headline)}</h3>
      <div class="chronicle-body">${renderMarkdownLite(issue.body_md)}</div>
    </section>
  ` : `<section class="card"><p>No Chronicle edition published yet.</p></section>`;
}

function renderBoardDrawer() {
  const goal = state.sharedGoal;
  els.drawerTitle.textContent = "Village Board & Ledger";
  els.drawerSubtitle.textContent = "Shared village goal, live balances & manager-checked transfers";

  els.drawerBody.innerHTML = `
    ${goal ? `
      <section class="card">
        <div class="card-title">
          <span>Shared Village Goal</span>
          <span class="chip chip-green">${goal.current} / ${goal.target} (${goal.pct}%)</span>
        </div>
        <p style="margin:0 0 8px;font-size:13px;font-weight:600">${esc(goal.title)}</p>
        <div class="vital-bar"><div class="vital-fill fill-nourish" style="width:${Math.min(100, goal.pct || 0)}%"></div></div>
      </section>
    ` : ""}
    <section class="card">
      <div class="card-title"><span>Credits Balances</span></div>
      <div class="chip-row">
        ${state.ledgerBalances.map((b) => `<span class="chip"><strong>${esc(b.name)}</strong>: ${b.credits} cr</span>`).join("")}
      </div>
    </section>
    <section class="card">
      <div class="card-title"><span>Credits Ledger &amp; Manager Checks</span></div>
      <div class="item-list">
        ${state.ledgerEntries.length ? state.ledgerEntries.slice(0, 20).map((e) => `
          <div class="list-item">
            <div class="list-item-head">
              <span>${esc(e.from_id)} → ${esc(e.to_id)} (${e.amount} cr)</span>
              <span class="chip ${e.status === "approved" ? "chip-green" : "chip-red"}">${esc(e.status)}</span>
            </div>
            <p>${esc(e.reason)}</p>
            ${e.approver_note ? `<p style="margin-top:4px;font-size:11px;color:var(--text-muted)">${esc(e.approver_note)}</p>` : ""}
          </div>
        `).join("") : "<p>No transfers recorded yet.</p>"}
      </div>
    </section>
  `;
}

function openDrawer(name, forceOpen = false) {
  if (!forceOpen && state.activeDrawer === name) {
    closeDrawer();
    return;
  }
  state.activeDrawer = name;
  setActiveTabButtons(name);
  els.drawer.classList.remove("hidden");
  els.drawerBack.classList.add("hidden");
  els.drawerTabs.classList.remove("hidden");
  els.drawerSwitcher.classList.add("hidden");
  syncLayoutChrome();
  renderDock();
  if (name === "feed") renderFeedDrawer();
  else if (name === "chronicle") renderChronicleDrawer();
  else if (name === "board") renderBoardDrawer();
}

// Wire topbar tabs, drawer tabs, back button, mobile FAB, goal pill, close button, and camera presets
for (const btn of document.querySelectorAll(".tab-btn")) {
  btn.addEventListener("click", () => openDrawer(btn.dataset.drawer));
}
for (const btn of document.querySelectorAll(".dtab-btn")) {
  btn.addEventListener("click", () => openDrawer(btn.dataset.drawer, true));
}
els.drawerBack.addEventListener("click", () => openDrawer("feed", true));
els.mobileFeedFab.addEventListener("click", () => openDrawer("feed", true));
els.goalPill.addEventListener("click", () => openDrawer("board", true));
els.drawerClose.addEventListener("click", closeDrawer);

for (const btn of document.querySelectorAll(".cam-btn")) {
  btn.addEventListener("click", () => {
    for (const b of document.querySelectorAll(".cam-btn")) b.classList.remove("active");
    btn.classList.add("active");
    village.focusPreset(btn.dataset.cam);
  });
}

window.addEventListener("resize", syncLayoutChrome);

// Real-time SSE EventSource ONLY — ZERO polling!
function connectSSE() {
  const es = new EventSource(`${API_BASE}/events`);
  es.onopen = () => {
    els.ssePill.classList.remove("offline");
    els.sseLabel.textContent = "Live";
  };
  es.onerror = () => {
    els.ssePill.classList.add("offline");
    els.sseLabel.textContent = "Reconnecting";
  };

  const onMove = (e) => {
    try {
      const d = JSON.parse(e.data);
      const inh = state.inhabitants.find((x) => x.id === d.inhabitant_id);
      if (inh) {
        inh.location = { ...(inh.location || {}), zone: d.zone, zone_label: d.zone_label || d.zone, x: d.x, y: d.y, z: d.z };
        if (d.activity) inh.current_activity = d.activity;
        if (d.animation === "sleeping") inh.activity_state = "sleeping";
        village.syncInhabitants(state.inhabitants);
        syncLabels();
        renderDock();

        const zoneName = d.zone_label || d.zone || "Village";
        state.liveMoves.unshift({
          key: `mv-${Date.now()}-${inh.id}`,
          kind: "activity",
          category: "Move",
          catClass: "",
          fromId: inh.id,
          toId: null,
          quote: "",
          title: `Moved to ${zoneName}`,
          summary: d.activity || `Walking around ${zoneName}`,
          createdAt: new Date().toISOString(),
        });
        if (state.liveMoves.length > 15) state.liveMoves.length = 15;
        if (state.activeDrawer === "feed") renderFeedDrawer();
      }
    } catch {}
  };

  const onVitals = (e) => {
    try {
      const d = JSON.parse(e.data);
      const inh = state.inhabitants.find((x) => x.id === d.inhabitant_id);
      if (inh && d.vitals) {
        inh.vitals = d.vitals;
        if (d.vitals.sleeping) inh.activity_state = "sleeping";
        renderDock();
        if (state.activeDrawer === "profile" && state.selectedId === inh.id) renderProfileDrawer();
      }
    } catch {}
  };

  const onChannel = (e) => {
    try {
      const d = JSON.parse(e.data);
      state.channelMessages.unshift(d);
      const inh = state.inhabitants.find((x) => x.id === d.author_id);
      if (inh) {
        inh.speech_bubble = d.content;
        syncLabels();
      }
      if (state.activeDrawer === "feed") renderFeedDrawer();
    } catch {}
  };

  const onActivity = (e) => {
    try {
      const d = JSON.parse(e.data);
      state.activities.unshift(d);
      if (state.activeDrawer === "feed") renderFeedDrawer();
    } catch {}
  };

  const onLedger = (e) => {
    try {
      const d = JSON.parse(e.data);
      state.ledgerEntries.unshift(d);
      if (state.activeDrawer === "board") renderBoardDrawer();
      if (state.activeDrawer === "feed") renderFeedDrawer();
    } catch {}
  };

  const onNewspaper = (e) => {
    try {
      const d = JSON.parse(e.data);
      state.newspaperLatest = d;
      if (state.activeDrawer === "chronicle") renderChronicleDrawer();
      if (state.activeDrawer === "feed") renderFeedDrawer();
    } catch {}
  };

  es.addEventListener("inhabitant_moved", onMove);
  es.addEventListener("vitals_updated", onVitals);
  es.addEventListener("channel_message", onChannel);
  es.addEventListener("activity", onActivity);
  es.addEventListener("credits_transfer", onLedger);
  es.addEventListener("newspaper_published", onNewspaper);
}

async function bootstrap() {
  const [stRes, bdRes, fdRes, npRes, lgRes] = await Promise.all([
    fetch(`${API_BASE}/state`),
    fetch(`${API_BASE}/board`),
    fetch(`${API_BASE}/feed?limit=40`),
    fetch(`${API_BASE}/newspaper`),
    fetch(`${API_BASE}/ledger`),
  ]);

  const [st, bd, fd, np, lg] = await Promise.all([
    stRes.json(), bdRes.json(), fdRes.json(), npRes.json(), lgRes.json(),
  ]);

  state.villageTime = st.village_time || st.village?.time;
  state.sharedGoal = bd.shared_goal || st.village?.shared_goal;
  state.inhabitants = st.inhabitants || [];
  state.board = bd.board || [];
  state.activities = fd.activities || [];
  state.channelMessages = fd.channel_messages || [];
  state.newspaperLatest = np.latest || null;
  state.newspaperIssues = np.issues || [];
  state.ledgerBalances = lg.balances || [];
  state.ledgerEntries = lg.entries || [];

  updateTopBar();
  renderDock();

  // Open persistent Live Feed drawer by default on desktop (>= 960px); keep mobile uncluttered
  if (isDesktop()) {
    openDrawer("feed", true);
  } else {
    syncLayoutChrome();
  }

  await village.populateVillage();
  village.syncInhabitants(state.inhabitants);
  syncLabels();
  els.loadingToast.classList.add("done");

  village.start(updateLabelPositions);
  connectSSE();
}

bootstrap().catch((err) => {
  console.error("Transovo World bootstrap error:", err);
  els.loadingToast.textContent = "Failed to load village state.";
});
