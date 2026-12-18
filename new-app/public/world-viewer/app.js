import { VillageScene, ZONE_LABELS } from "./scene.js";

const API_BASE = window.__WORLD_API_BASE__
  || (window.location.pathname.startsWith("/world-viewer") ? "/api/world" : "../world");

const DESKTOP_BP = 960;
const isEmbedded = new URLSearchParams(window.location.search).get("embedded") === "1";
if (isEmbedded) document.documentElement.classList.add("embedded");

const state = {
  villageTime: null,
  sharedGoal: null,
  inhabitants: [],
  inhabitantDetails: new Map(),
  board: [],
  activities: [],
  channelMessages: [],
  milestones: [],
  liveMoves: [],
  expandedFeedIds: new Set(),
  catchupOpen: true,
  newspaperLatest: null,
  newspaperIssues: [],
  ledgerBalances: [],
  ledgerEntries: [],
  activeDrawer: null, // 'feed' | 'profile' | 'chronicle' | 'board' | null
  selectedId: null,
  labelEls: new Map(),
  zoneEls: new Map(),
};

const els = {
  canvas: document.getElementById("world-canvas"),
  zonesLayer: document.getElementById("zones-layer"),
  connectorsLayer: document.getElementById("connectors-layer"),
  labelsLayer: document.getElementById("labels-layer"),
  ssePill: document.getElementById("sse-pill"),
  sseLabel: document.getElementById("sse-label"),
  timePill: document.getElementById("time-pill"),
  goalPill: document.getElementById("goal-pill"),
  goalLabel: document.getElementById("goal-label"),
  dockWrap: document.getElementById("dock-wrap"),
  dock: document.getElementById("inhabitant-dock"),
  dockGoalBar: document.getElementById("dock-goal-bar"),
  dockGoalTitle: document.getElementById("dock-goal-title"),
  dockGoalCount: document.getElementById("dock-goal-count"),
  dockGoalFill: document.getElementById("dock-goal-fill"),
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

function isDesktop() { return window.innerWidth >= DESKTOP_BP; }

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
  } catch { return ""; }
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
  } catch { return ""; }
}

function statusLabel(s) {
  if (s === "sleeping") return "Asleep";
  if (s === "awake_working") return "Building";
  if (s === "awake_fun") return "Unwinding";
  return "Social";
}

function inferActivityVisual(inh) {
  const actState = inh.activity_state || "awake_social";
  const text = ((inh.current_activity || "") + " " + (inh.speech_bubble || "")).toLowerCase();
  if (actState === "sleeping" || text.includes("sleep")) return { icon: "💤", verb: "asleep" };
  if (text.includes("eat") || text.includes("meal") || text.includes("dinner") || text.includes("lunch") || text.includes("snack")) return { icon: "🍽️", verb: "eating" };
  if (text.includes("build") || text.includes("tool") || text.includes("workshop") || text.includes("prototype") || text.includes("auditor") || actState === "awake_working") return { icon: "🔨", verb: "building" };
  if (text.includes("read") || text.includes("library") || text.includes("research") || text.includes("study") || text.includes("news")) return { icon: "📖", verb: "researching" };
  if (text.includes("debate") || text.includes("talk") || text.includes("chat") || text.includes("merge") || inh.speech_bubble) return { icon: "💬", verb: "in conversation" };
  return { icon: "🧭", verb: "exploring" };
}

function getInhabitant(id) {
  if (!id) return null;
  const key = String(id).toLowerCase();
  return state.inhabitants.find((x) => x.id === key) || null;
}

function getCreditsFor(id) {
  const b = state.ledgerBalances.find((x) => x.id === id);
  if (b && Number.isFinite(b.credits)) return b.credits;
  const inh = getInhabitant(id);
  return inh?.credits ?? 0;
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
    const g = state.sharedGoal;
    const done = g.completed || (g.current >= g.target && g.target > 0);
    els.goalLabel.textContent = done ? `Goal ${g.current}/${g.target} ✓` : `Goal ${g.current}/${g.target}`;
    if (els.dockGoalTitle) {
      els.dockGoalTitle.textContent = `Village Goal: ${g.title || "Shared Library"}`;
    }
    if (els.dockGoalCount) {
      els.dockGoalCount.textContent = done ? `${g.current}/${g.target} — Complete` : `${g.current}/${g.target} (${g.pct || 0}%)`;
    }
    if (els.dockGoalFill) {
      els.dockGoalFill.style.width = `${Math.min(100, g.pct || 0)}%`;
    }
  }
}

function syncLayoutChrome() {
  const open = Boolean(state.activeDrawer);
  els.dockWrap.classList.toggle("drawer-open", open && isDesktop());
  els.mobileFeedFab.classList.toggle("hidden", open);
}

// Always-on-screen Cast Scoreboard Strip (name + live plain-English status + credits)
function renderDock() {
  els.dock.innerHTML = state.inhabitants
    .map((inh) => {
      const selected = state.selectedId === inh.id && state.activeDrawer === "profile";
      const act = inh.activity_state || "awake_social";
      const vis = inferActivityVisual(inh);
      const cr = getCreditsFor(inh.id);
      return `
        <button class="dock-item ${selected ? "selected" : ""}" data-id="${esc(inh.id)}" type="button">
          <span class="dock-avatar" style="background:${esc(inh.accent_color || "#3B82F6")}">
            ${esc((inh.name || "?")[0])}
            <span class="dock-status-dot status-${esc(act)}" title="${esc(vis.verb)}"></span>
          </span>
          <span class="dock-meta">
            <span class="dock-name">${esc(inh.name)} <span class="dock-credits">${cr} cr</span></span>
            <span class="dock-sub">${vis.icon} ${esc(vis.verb)}</span>
          </span>
        </button>
      `;
    })
    .join("");

  for (const btn of els.dock.querySelectorAll(".dock-item")) {
    btn.addEventListener("click", () => openInhabitantProfile(btn.dataset.id, true));
  }
}

function initZoneLabels() {
  if (!els.zonesLayer) return;
  els.zonesLayer.innerHTML = "";
  state.zoneEls.clear();
  for (const z of ZONE_LABELS) {
    const el = document.createElement("div");
    el.className = "zone-tag" + (z.major ? " zone-major" : "");
    el.textContent = z.label;
    els.zonesLayer.appendChild(el);
    state.zoneEls.set(z.id, { el, zone: z });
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
    const vis = inferActivityVisual(inh);
    const rawSpeech = act === "sleeping"
      ? "Zzz… sleeping at home"
      : (inh.speech_bubble || inh.current_activity || "").replace(/\s+/g, " ").trim();
    const speech = rawSpeech.length > 96 ? rawSpeech.slice(0, 95).trimEnd() + "…" : rawSpeech;
    el.innerHTML = `
      ${speech ? `<div class="cube-speech"><span class="cube-speech-text">${esc(speech)}</span></div>` : ""}
      <div class="cube-nametag">
        <span class="swatch" style="background:${esc(inh.accent_color || "#3B82F6")}"></span>
        <span class="cube-act-icon" title="${esc(vis.verb)}">${vis.icon}</span>
        <span>${esc(inh.name)}</span>
        <span class="state-tag">${esc(vis.verb)}</span>
      </div>
    `;
  }
}

// 2D Screen-Space AABB Bubble De-Overlap Solver + Subtle Connector Stems + 3D Map Location Labels
function updateLabelPositions() {
  const w = els.canvas.clientWidth || window.innerWidth;
  const h = els.canvas.clientHeight || window.innerHeight;
  const drawerVisible = !els.drawer.classList.contains("hidden");
  const desktop = w >= DESKTOP_BP;

  const leftBound = 10;
  const rightBound = desktop && drawerVisible ? Math.max(240, w - 422) : w - 10;
  const topBound = desktop ? 114 : 104;
  const bottomBound = h - (desktop ? 118 : 152);
  const GAP = 10;

  // 1. Update subtle 3D map location tags
  for (const { el, zone } of state.zoneEls.values()) {
    const pt = village.getZoneScreenPosition(zone);
    if (!pt || pt.x < 28 || pt.x > rightBound - 28 || pt.y < topBound - 10 || pt.y > bottomBound + 12) {
      el.style.opacity = "0";
    } else {
      el.style.opacity = zone.major ? "0.92" : "0.72";
      el.style.left = `${pt.x.toFixed(1)}px`;
      el.style.top = `${pt.y.toFixed(1)}px`;
    }
  }

  // 2. Project & de-overlap inhabitant bubbles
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
    items.push({ id: inh.id, el, anchorX: pt.x, anchorY: pt.y, x: clampedX, y: clampedY, w: bw, h: bh, halfW });
  }

  items.sort((a, b) => a.y - b.y || a.x - b.x);

  for (let pass = 0; pass < 14; pass++) {
    let anyOverlap = false;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j];
        const ox = Math.min(a.x + a.halfW, b.x + b.halfW) - Math.max(a.x - a.halfW, b.x - b.halfW) + GAP;
        const oy = Math.min(a.y, b.y) - Math.max(a.y - a.h, b.y - b.h) + GAP;
        if (ox > 0 && oy > 0) {
          anyOverlap = true;
          if (oy <= ox * 0.85) {
            const shift = oy * 0.52;
            a.y -= shift; b.y += shift;
          } else {
            const dir = a.x <= b.x ? 1 : -1;
            const shift = ox * 0.52;
            a.x -= dir * shift; b.x += dir * shift;
          }
        }
      }
    }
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
  if (els.connectorsLayer) els.connectorsLayer.innerHTML = svgHtml;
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

// Deterministic public "Chasing right now" derivation (strictly public bounties/projects/work — never private goals)
function derivePublicMotivation(inh, detail) {
  const id = inh.id;
  const approvedBounty = state.ledgerEntries.find((e) => e.status === "approved" && (e.to_id === id || e.from_id === id));
  const latestWork = state.activities.find(
    (a) => a.inhabitant_id === id && (a.event_type === "artifact_created" || a.event_type === "skill_saved")
  );
  const boardRow = state.board.find((b) => b.id === id);

  if (approvedBounty && approvedBounty.to_id === id) {
    const payer = getInhabitant(approvedBounty.from_id)?.name || approvedBounty.from_id;
    return `Earned ${approvedBounty.amount} cr from ${payer}: ${(approvedBounty.reason || "").slice(0, 110)}`;
  }
  if (latestWork) {
    return `${latestWork.title}${boardRow?.current_activity ? " · Now: " + boardRow.current_activity : ""}`;
  }
  if (approvedBounty && approvedBounty.from_id === id) {
    const payee = getInhabitant(approvedBounty.to_id)?.name || approvedBounty.to_id;
    return `Coordinating bounties (paid ${payee} ${approvedBounty.amount} cr) · ${boardRow?.current_activity || "Leading village merge"}`;
  }
  const latestArt = detail?.artifacts?.[0];
  if (latestArt) return `Refining verified tool ${latestArt.filename}`;
  return boardRow?.current_activity || inh.current_activity || "Active in the village";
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
      if (state.activeDrawer === "profile" && state.selectedId === id) renderProfileDrawer();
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
  const vis = inferActivityVisual(inh);
  const chasing = derivePublicMotivation(inh, detail);

  els.drawerTitle.textContent = inh.name;
  els.drawerSubtitle.textContent = `${vis.icon} ${vis.verb} · ${inh.location?.zone_label || inh.location?.zone || "Village"} · ${getCreditsFor(inh.id)} cr`;

  const skills = detail?.skills || rec.verified_skills || [];
  const artifacts = detail?.artifacts || [];
  const journals = detail?.journals || [];
  const reflections = (detail?.memory_stream || []).filter((m) => m.kind === "reflection").slice(0, 4);

  const sleepNote = inh.activity_state === "sleeping" && inh.sleep_until
    ? `Sleeping at home until ${fmtShortTime(inh.sleep_until)} (0 tokens burned)`
    : `Awake ${v.hours_awake ?? 0}h / 18h cap · Slept ${v.sleep_hours_last_24h ?? 0}h in last 24h (6–8h required)`;

  els.drawerBody.innerHTML = `
    <section class="chasing-card">
      <div class="chasing-kicker">Chasing Right Now (Public)</div>
      <p class="chasing-text">${esc(chasing)}</p>
    </section>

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
        <span class="chip chip-green">${getCreditsFor(inh.id)} credits</span>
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

// Deterministic "Story So Far" extractor ($0 LLM calls)
function renderStorySoFarHtml() {
  const issue = state.newspaperLatest || state.newspaperIssues[0];
  const dayLabel = state.villageTime?.dayKey ? `Day 1 · ${state.villageTime.dayKey}` : "Live Village";
  const bullets = [];

  if (issue?.body_md) {
    const leadMatch = issue.body_md.match(/### Front Page Lead\s*\n([^#\n][^\n]+)/i);
    if (leadMatch?.[1]) {
      const firstSentence = leadMatch[1].trim().split(/(?<=\.)\s+/)[0];
      if (firstSentence) bullets.push(firstSentence.slice(0, 165));
    }
  }
  const latestApproved = state.ledgerEntries.find((e) => e.status === "approved");
  if (latestApproved) {
    const f = getInhabitant(latestApproved.from_id)?.name || latestApproved.from_id;
    const t = getInhabitant(latestApproved.to_id)?.name || latestApproved.to_id;
    bullets.push(`${f} paid ${t} ${latestApproved.amount} cr — ${(latestApproved.reason || "").slice(0, 90)}`);
  }
  const latestRejected = state.ledgerEntries.find((e) => e.status === "rejected");
  if (latestRejected) {
    const f = getInhabitant(latestRejected.from_id)?.name || latestRejected.from_id;
    bullets.push(`${f}'s unbacked ${latestRejected.amount}-credit transfer was rejected by the manager check.`);
  }
  const latestSkill = state.activities.find((a) => a.event_type === "skill_saved" || a.event_type === "artifact_created");
  if (latestSkill && bullets.length < 4) {
    const who = getInhabitant(latestSkill.inhabitant_id)?.name || latestSkill.inhabitant_id;
    bullets.push(`${who}: ${(latestSkill.title || "").slice(0, 100)}`);
  }

  return `
    <section class="story-card">
      <div class="story-head">
        <span class="story-kicker">Story So Far</span>
        <span class="story-day-pill">${esc(dayLabel)}</span>
      </div>
      ${issue?.headline ? `<h3 class="story-headline">${esc(issue.headline)}</h3>` : ""}
      <ul class="story-bullets">
        ${bullets.slice(0, 4).map((b) => `<li>${esc(b)}</li>`).join("")}
      </ul>
    </section>
  `;
}

// Auto-pulled "Firsts" strip (deterministically from /world/milestones + /world/ledger + /world/newspaper)
function renderFirstsStripHtml() {
  const pills = [];
  const iconMap = {
    first_artifact_created: "🔨",
    first_skill_discovered: "⚡",
    first_skill_shared: "📚",
    first_collaboration: "🤝",
    first_journal_written: "📓",
  };
  for (const m of state.milestones.slice(0, 5)) {
    const who = getInhabitant(m.inhabitant_id)?.name || m.inhabitant_id || "Village";
    const shortTitle = (m.title || m.key || "").replace(/^First Village /, "First ").replace(/^First Verified /, "First ");
    pills.push({
      icon: iconMap[m.key] || "★",
      label: shortTitle,
      who,
      inhId: m.inhabitant_id,
      time: fmtShortTime(m.achieved_at),
      desc: m.description || m.title,
    });
  }
  const firstPaid = [...state.ledgerEntries].reverse().find((e) => e.status === "approved");
  if (firstPaid) {
    const toName = getInhabitant(firstPaid.to_id)?.name || firstPaid.to_id;
    pills.push({
      icon: "💰",
      label: `First Bounty (${firstPaid.amount} cr)`,
      who: toName,
      inhId: firstPaid.to_id,
      time: fmtShortTime(firstPaid.created_at),
      desc: firstPaid.reason,
    });
  }
  const firstRej = [...state.ledgerEntries].reverse().find((e) => e.status === "rejected");
  if (firstRej) {
    const fromName = getInhabitant(firstRej.from_id)?.name || firstRej.from_id;
    pills.push({
      icon: "🛑",
      label: "First Transfer Rejected",
      who: fromName,
      inhId: firstRej.from_id,
      time: fmtShortTime(firstRej.created_at),
      desc: firstRej.reason,
    });
  }
  if (!pills.length) return "";
  return `
    <section class="firsts-wrap">
      <div class="firsts-label">Village Firsts</div>
      <div class="firsts-strip">
        ${pills.map((p) => `
          <button class="first-pill" data-open-profile="${esc(p.inhId || "")}" type="button" title="${esc((p.desc || "") + (p.time ? " · " + p.time : ""))}">
            <span>${p.icon}</span>
            <span>${esc(p.label)}</span>
            <span class="first-who">· ${esc(p.who)}${p.time ? " " + esc(p.time) : ""}</span>
          </button>
        `).join("")}
      </div>
    </section>
  `;
}

// "Today in 60 Seconds" deterministic top 4-5 signal highlights
function renderCatchupHtml() {
  const highlights = [];
  const latestPaid = state.ledgerEntries.find((e) => e.status === "approved");
  if (latestPaid) {
    const f = getInhabitant(latestPaid.from_id)?.name || latestPaid.from_id;
    const t = getInhabitant(latestPaid.to_id)?.name || latestPaid.to_id;
    highlights.push({ text: `💰 ${f} paid ${t} ${latestPaid.amount} cr for verified work.`, time: fmtShortTime(latestPaid.created_at) });
  }
  const latestRej = state.ledgerEntries.find((e) => e.status === "rejected");
  if (latestRej) {
    const f = getInhabitant(latestRej.from_id)?.name || latestRej.from_id;
    highlights.push({ text: `🛑 ${f}'s ${latestRej.amount} cr unbacked giveaway was blocked.`, time: fmtShortTime(latestRej.created_at) });
  }
  const latestBuild = state.activities.find((a) => a.event_type === "artifact_created" || a.event_type === "skill_saved");
  if (latestBuild) {
    const who = getInhabitant(latestBuild.inhabitant_id)?.name || latestBuild.inhabitant_id;
    highlights.push({ text: `🔨 ${who} shipped: ${(latestBuild.title || "").slice(0, 82)}`, time: fmtShortTime(latestBuild.created_at) });
  }
  const latestDm = state.activities.find((a) => a.event_type === "direct_message");
  if (latestDm) {
    const f = getInhabitant(latestDm.payload?.from_id || latestDm.inhabitant_id)?.name || latestDm.inhabitant_id;
    const t = getInhabitant(latestDm.payload?.to_id)?.name || latestDm.payload?.to_id || "";
    const snippet = (latestDm.payload?.content || latestDm.summary || "").replace(/\s+/g, " ").slice(0, 74);
    highlights.push({ text: `💬 ${f} → ${t}: “${snippet}…”`, time: fmtShortTime(latestDm.created_at) });
  }
  if (state.newspaperLatest) {
    highlights.push({ text: `📰 Chronicle #${state.newspaperLatest.issue_number}: ${state.newspaperLatest.headline}`, time: state.newspaperLatest.issue_date || "" });
  }
  if (!highlights.length) return "";
  return `
    <section class="catchup-card">
      <button id="catchup-toggle" class="catchup-toggle" type="button">
        <span>⚡ Today in 60 Seconds</span>
        <span>${state.catchupOpen ? "▾" : "▸"}</span>
      </button>
      <div class="catchup-list ${state.catchupOpen ? "" : "hidden"}">
        ${highlights.slice(0, 5).map((h) => `
          <div class="catchup-item">
            <span>${esc(h.text)}</span>
            <span class="catchup-time">${esc(h.time)}</span>
          </div>
        `).join("")}
      </div>
    </section>
  `;
}

// Unified chronological Spectator Live Feed
function buildUnifiedFeed() {
  const items = [];
  const seenChannelMsgIds = new Set();

  for (const a of state.activities) {
    const p = a.payload || {};
    const type = a.event_type || "activity";
    if (type === "channel_post" && p.id != null) seenChannelMsgIds.add(String(p.id));
    if (type === "direct_message") {
      items.push({
        key: `act-${a.id}`, kind: "dialogue", category: "Dialogue", catClass: "cat-dialogue",
        fromId: p.from_id || a.inhabitant_id, toId: p.to_id || null,
        quote: p.content || a.summary || "", title: "", summary: "", createdAt: a.created_at || p.created_at,
      });
    } else if (type === "channel_post") {
      const ch = p.channel || "town-square";
      items.push({
        key: `act-${a.id}`, kind: "channel", category: `#${ch}`, catClass: "cat-channel",
        fromId: p.author_id || a.inhabitant_id, toId: null,
        quote: p.content || a.summary || "", title: "", summary: "", createdAt: a.created_at || p.created_at,
      });
    } else if (type === "artifact_created" || type === "skill_saved") {
      items.push({
        key: `act-${a.id}`, kind: "build", category: type === "skill_saved" ? "Skill" : "Build", catClass: "cat-build",
        fromId: a.inhabitant_id, toId: null, quote: "",
        title: a.title || (type === "skill_saved" ? "Learned a new skill" : "Built an artifact"),
        summary: a.summary || "", createdAt: a.created_at,
      });
    } else if (type === "credits_transfer") {
      items.push({
        key: `act-${a.id}`, kind: "trade", category: "Trade", catClass: "cat-trade",
        fromId: p.from_id || a.inhabitant_id, toId: p.to_id || null, quote: "",
        title: a.title || "Credits transfer", summary: a.summary || p.reason || "", createdAt: a.created_at,
      });
    } else {
      const catMap = { journal_written: "Journal", reflection_created: "Reflection", newspaper_published: "Chronicle" };
      items.push({
        key: `act-${a.id}`, kind: "activity", category: catMap[type] || "Update", catClass: "",
        fromId: a.inhabitant_id, toId: null, quote: "",
        title: a.title || type.replace(/_/g, " "), summary: a.summary || "", createdAt: a.created_at,
      });
    }
  }

  for (const m of state.channelMessages) {
    if (m.id != null && seenChannelMsgIds.has(String(m.id))) continue;
    items.push({
      key: `ch-${m.id || m.created_at}`, kind: "channel", category: `#${m.channel || "town-square"}`, catClass: "cat-channel",
      fromId: m.author_id, toId: null, quote: m.content || "", title: "", summary: "", createdAt: m.created_at,
    });
  }
  for (const mv of state.liveMoves) items.push(mv);

  items.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  return items.slice(0, 60);
}

function renderFeedDrawer() {
  els.drawerTitle.textContent = "Live Village Feed";
  els.drawerSubtitle.textContent = "Story so far, dialogue quotes & real-time events · click any name";

  const items = buildUnifiedFeed();
  const feedHtml = items.length ? items.map((it) => {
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
  }).join("") : `<section class="card"><p class="feed-summary">Waiting for village activity…</p></section>`;

  els.drawerBody.innerHTML = renderStorySoFarHtml() + renderFirstsStripHtml() + renderCatchupHtml() + feedHtml;

  const catchupBtn = els.drawerBody.querySelector("#catchup-toggle");
  if (catchupBtn) {
    catchupBtn.addEventListener("click", () => {
      state.catchupOpen = !state.catchupOpen;
      renderFeedDrawer();
    });
  }
  for (const btn of els.drawerBody.querySelectorAll("[data-open-profile]")) {
    const pid = btn.dataset.openProfile;
    if (pid && getInhabitant(pid)) {
      btn.addEventListener("click", () => openInhabitantProfile(pid, true));
    }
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
  if (!forceOpen && state.activeDrawer === name) { closeDrawer(); return; }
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

for (const btn of document.querySelectorAll(".tab-btn")) {
  btn.addEventListener("click", () => openDrawer(btn.dataset.drawer));
}
for (const btn of document.querySelectorAll(".dtab-btn")) {
  btn.addEventListener("click", () => openDrawer(btn.dataset.drawer, true));
}
els.drawerBack.addEventListener("click", () => openDrawer("feed", true));
els.mobileFeedFab.addEventListener("click", () => openDrawer("feed", true));
els.goalPill.addEventListener("click", () => openDrawer("board", true));
if (els.dockGoalBar) els.dockGoalBar.addEventListener("click", () => openDrawer("board", true));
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
  es.onopen = () => { els.ssePill.classList.remove("offline"); els.sseLabel.textContent = "Live"; };
  es.onerror = () => { els.ssePill.classList.add("offline"); els.sseLabel.textContent = "Reconnecting"; };

  es.addEventListener("inhabitant_moved", (e) => {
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
          key: `mv-${Date.now()}-${inh.id}`, kind: "activity", category: "Move", catClass: "",
          fromId: inh.id, toId: null, quote: "", title: `Moved to ${zoneName}`,
          summary: d.activity || `Walking around ${zoneName}`, createdAt: new Date().toISOString(),
        });
        if (state.liveMoves.length > 15) state.liveMoves.length = 15;
        if (state.activeDrawer === "feed") renderFeedDrawer();
      }
    } catch {}
  });

  es.addEventListener("vitals_updated", (e) => {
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
  });

  es.addEventListener("channel_message", (e) => {
    try {
      const d = JSON.parse(e.data);
      state.channelMessages.unshift(d);
      const inh = state.inhabitants.find((x) => x.id === d.author_id);
      if (inh) { inh.speech_bubble = d.content; syncLabels(); }
      if (state.activeDrawer === "feed") renderFeedDrawer();
    } catch {}
  });

  es.addEventListener("activity", (e) => {
    try {
      const d = JSON.parse(e.data);
      state.activities.unshift(d);
      if (state.activeDrawer === "feed") renderFeedDrawer();
    } catch {}
  });

  es.addEventListener("credits_transfer", (e) => {
    try {
      const d = JSON.parse(e.data);
      state.ledgerEntries.unshift(d);
      if (state.activeDrawer === "board") renderBoardDrawer();
      if (state.activeDrawer === "feed") renderFeedDrawer();
    } catch {}
  });

  es.addEventListener("newspaper_published", (e) => {
    try {
      const d = JSON.parse(e.data);
      state.newspaperLatest = d;
      if (state.activeDrawer === "chronicle") renderChronicleDrawer();
      if (state.activeDrawer === "feed") renderFeedDrawer();
    } catch {}
  });
}

async function bootstrap() {
  const [stRes, bdRes, fdRes, npRes, lgRes, msRes] = await Promise.all([
    fetch(`${API_BASE}/state`),
    fetch(`${API_BASE}/board`),
    fetch(`${API_BASE}/feed?limit=40`),
    fetch(`${API_BASE}/newspaper`),
    fetch(`${API_BASE}/ledger`),
    fetch(`${API_BASE}/milestones`),
  ]);

  const [st, bd, fd, np, lg, ms] = await Promise.all([
    stRes.json(), bdRes.json(), fdRes.json(), npRes.json(), lgRes.json(), msRes.json(),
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
  state.milestones = ms.milestones || [];

  updateTopBar();
  renderDock();
  initZoneLabels();

  if (isDesktop()) openDrawer("feed", true);
  else syncLayoutChrome();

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
