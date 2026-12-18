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
v3InitState();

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
      const isDeceased = inh.alive === 0;
      const lf = v37LifeForce(inh);
      const lfBadge = isDeceased
        ? '<span class="dock-deceased-tag" title="Deceased">🪦</span>'
        : (lf < 45 ? `<span class="dock-lf-warn" title="Low Life Force">♥ ${lf}</span>` : "");
      return `
        <button class="dock-item ${selected ? "selected" : ""} ${isDeceased ? "dock-deceased" : ""}" data-id="${esc(inh.id)}" type="button">
          <span class="dock-avatar" style="background:${esc(inh.accent_color || "#3B82F6")}">
            ${isDeceased ? "🪦" : esc((inh.name || "?")[0])}
            ${isDeceased ? "" : `<span class="dock-status-dot status-${esc(act)}" title="${esc(vis.verb)}"></span>`}
          </span>
          <span class="dock-meta">
            <span class="dock-name">${esc(inh.name)} <span class="dock-credits">${cr} cr</span>${lfBadge}</span>
            <span class="dock-sub">${isDeceased ? "🪦 Deceased" : `${vis.icon} ${esc(vis.verb)}`}</span>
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
  if (state.selectedId !== id || state.activeDrawer !== "profile") state.v3ProfileTab = "overview";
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

  if (state.v3ProfileTab === "mind" || state.v3ProfileTab === "growth") {
    els.drawerBody.innerHTML = v3ProfileTabsHtml() + (state.v3ProfileTab === "mind" ? v3MindHtml(inh) : v3GrowthHtml(inh));
    v3BindProfileTabs(inh.id);
    return;
  }

  els.drawerBody.innerHTML = v3ProfileTabsHtml() + `
    <section class="chasing-card">
      <div class="chasing-kicker">Chasing Right Now (Public)</div>
      <p class="chasing-text">${esc(chasing)}</p>
    </section>

    ${v37ProfileAlertsHtml(inh)}

    <section class="card">
      <div class="card-title">
        <span>Real-Life Simulation Vitals</span>
        <span class="v35-rel-badges">
          ${v35MoodBadgeHtml(inh, v)}
          <span class="chip">${inh.alive === 0 ? "🪦 Deceased" : esc(statusLabel(inh.activity_state))}</span>
        </span>
      </div>
      ${v37ProfileFinanceAndLifeForceHtml(inh)}
      <div class="vital-row">
        <div class="vital-head"><span>Energy</span><span>${v.energy_pct ?? 100}%</span></div>
        <div class="vital-bar"><div class="vital-fill fill-energy" style="width:${v3Clamp(v.energy_pct ?? 100)}%"></div></div>
      </div>
      <div class="vital-row">
        <div class="vital-head"><span>Nourishment</span><span>${v.nourishment_pct ?? 80}%</span></div>
        <div class="vital-bar"><div class="vital-fill fill-nourish" style="width:${v3Clamp(v.nourishment_pct ?? 80)}%"></div></div>
      </div>
      <div class="vital-row">
        <div class="vital-head"><span>Fun &amp; Morale</span><span>${v35FunPct(inh, v)}%</span></div>
        <div class="vital-bar"><div class="vital-fill fill-fun" style="width:${v3Clamp(v35FunPct(inh, v))}%"></div></div>
      </div>
      <div class="vital-row">
        <div class="vital-head"><span>Burnout</span><span>${v35BurnoutPct(inh, v)}%</span></div>
        <div class="vital-bar"><div class="vital-fill ${v35BurnoutPct(inh, v) <= 25 ? "fill-burnout-low" : "fill-burnout"}" style="width:${v3Clamp(v35BurnoutPct(inh, v))}%"></div></div>
      </div>
      <div class="vital-row">
        <div class="vital-head"><span>Reputation / Trust</span><span>${v.reputation ?? 70} / 100</span></div>
        <div class="vital-bar"><div class="vital-fill fill-rep" style="width:${v3Clamp(v.reputation ?? 70)}%"></div></div>
      </div>
      <div class="disclaimer-note" style="margin:10px 0 0">${esc(sleepNote)}</div>
    </section>
    ${v37ProfileAmbitionAndAlignmentHtml(inh)}
    ${v35ProfileLifestyleHtml(inh)}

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
  v3BindProfileTabs(inh.id);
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
    } else if (type === "curveball_started" || type === "curveball_resolved" || type === "curveball_claimed") {
      items.push({
        key: `act-${a.id}`, kind: "life", lifeKind: "curveball", category: "⚡ Curveball", catClass: "cat-curveball",
        fromId: a.inhabitant_id || null, toId: null, quote: "",
        title: a.title || "Village Curveball", summary: a.summary || p.description || "", createdAt: a.created_at,
      });
    } else if (type === "competition_started" || type === "competition_entry" || type === "competition_resolved") {
      items.push({
        key: `act-${a.id}`, kind: "life", lifeKind: "competition", category: "🏆 Contest", catClass: "cat-competition",
        fromId: p.inhabitant_id || a.inhabitant_id || null, toId: null, quote: "",
        title: a.title || "Mini-Competition", summary: a.summary || p.pitch || p.prompt || "", createdAt: a.created_at,
      });
    } else if (
      type === "invite_sent" || type === "invite_accepted" || type === "invite_declined" || type === "invite_responded" ||
      type === "leisure_activity" || type === "hangout" || type === "outing" || type === "gift_given" ||
      type === "argument" || type === "makeup" || type === "romance_event" || type === "fun_spent"
    ) {
      const lifeCat = type.startsWith("invite_") ? "☕ Invite" : type === "gift_given" ? "🎁 Gift" : type === "argument" ? "⚡ Argument" : type === "romance_event" ? "💛 Romance" : "✨ Village Life";
      items.push({
        key: `act-${a.id}`, kind: "life", lifeKind: "life", category: lifeCat, catClass: "cat-life",
        fromId: p.from_id || a.inhabitant_id || null, toId: p.to_id || null, quote: "",
        title: a.title || v3TitleCase(type), summary: a.summary || p.note || p.activity || "", createdAt: a.created_at,
      });
    } else if (type === "business_launched" || type === "business_created" || type === "business_updated" || type === "business_pitched") {
      items.push({
        key: `act-${a.id}`, kind: "life", lifeKind: "business", category: "🏪 Business", catClass: "cat-business",
        fromId: p.owner_id || a.inhabitant_id || null, toId: p.target_id || null, quote: "",
        title: a.title || "Village Business", summary: a.summary || p.pitch || "", createdAt: a.created_at,
      });
    } else if (type.startsWith("deal_") || type === "b2b_deal" || type === "service_negotiation") {
      items.push({
        key: `act-${a.id}`, kind: "life", lifeKind: "deal", category: "🤝 Deal", catClass: "cat-deal",
        fromId: p.proposer_id || p.from_id || a.inhabitant_id || null, toId: p.target_id || p.to_id || null, quote: "",
        title: a.title || "B2B Deal", summary: a.summary || p.terms || p.note || "", createdAt: a.created_at,
      });
    } else if (type === "business_sale" || type === "sale_completed" || type === "customer_reaction" || type === "business_review") {
      items.push({
        key: `act-${a.id}`, kind: "life", lifeKind: "sale", category: "💸 Sale", catClass: "cat-sale",
        fromId: p.buyer_id || a.inhabitant_id || null, toId: p.seller_id || p.owner_id || null, quote: "",
        title: a.title || "Village Sale", summary: a.summary || p.review || p.note || "", createdAt: a.created_at,
      });
    } else if (type === "rumor_spread" || type === "private_rumor" || type === "whisper_rumor") {
      items.push({
        key: `act-${a.id}`, kind: "life", lifeKind: "drama", category: "🤫 Rumor", catClass: "cat-drama",
        fromId: p.actor_id || a.inhabitant_id || null, toId: p.recipient_id || p.target_id || null, quote: "",
        title: a.title || "Village Rumor", summary: a.summary || p.content || "", createdAt: a.created_at,
      });
    } else if (type === "dm_leaked" || type === "leak_dm" || type === "private_leak") {
      items.push({
        key: `act-${a.id}`, kind: "life", lifeKind: "drama", category: "🧨 Leak", catClass: "cat-drama",
        fromId: p.actor_id || a.inhabitant_id || null, toId: p.target_id || null, quote: "",
        title: a.title || "DM Leaked", summary: a.summary || p.content || "", createdAt: a.created_at,
      });
    } else if (type === "business_sabotage" || type === "sabotage_rival" || type === "sabotage") {
      items.push({
        key: `act-${a.id}`, kind: "life", lifeKind: "drama", category: "🗡️ Sabotage", catClass: "cat-drama",
        fromId: p.actor_id || a.inhabitant_id || null, toId: p.target_id || null, quote: "",
        title: a.title || "Rival Sabotage", summary: a.summary || p.content || "", createdAt: a.created_at,
      });
    } else if (type === "public_accusation" || type === "public_callout" || type === "callout") {
      items.push({
        key: `act-${a.id}`, kind: "life", lifeKind: "drama", category: "⚖️ Call-Out", catClass: "cat-drama",
        fromId: p.actor_id || a.inhabitant_id || null, toId: p.target_id || null, quote: "",
        title: a.title || "Public Call-Out", summary: a.summary || p.content || "", createdAt: a.created_at,
      });
    } else if (type === "inhabitant_died" || type === "obituary" || type === "death") {
      items.push({
        key: `act-${a.id}`, kind: "life", lifeKind: "obituary", category: "🪦 Obituary", catClass: "cat-obituary",
        fromId: p.inhabitant_id || a.inhabitant_id || null, toId: null, quote: "",
        title: a.title || "Village Obituary", summary: a.summary || p.cause_of_death || "", createdAt: a.created_at,
      });
    } else if (type === "director_goal_changed") {
      items.push({
        key: `act-${a.id}`, kind: "life", lifeKind: "director", category: "🎬 Director", catClass: "cat-curveball",
        fromId: null, toId: null, quote: "",
        title: a.title || "Village Goal Updated", summary: a.summary || "", createdAt: a.created_at,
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
  for (const t of state.v3Thoughts || []) if (t && t.thought) items.push(v3ThoughtItem(t));

  items.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  return items.slice(0, 60);
}

function renderFeedDrawer() {
  els.drawerTitle.textContent = "Live Village Feed";
  els.drawerSubtitle.textContent = "Story so far, dialogue quotes & real-time events · click any name";

  const filter = state.v3FeedFilter || "all";
  const items = buildUnifiedFeed().filter((it) => {
    if (filter === "dialogue") return it.kind === "dialogue" || it.kind === "channel";
    if (filter === "thoughts") return it.kind === "thought";
    if (filter === "life") return it.kind === "life";
    if (filter === "chronicle") return it.category === "Chronicle" || it.category === "Journal" || it.category === "Reflection";
    return true;
  });
  const feedHtml = items.length ? items.map((it) => {
    if (it.kind === "thought") return v3ThoughtCardHtml(it);
    const exact = fmtShortTime(it.createdAt);
    const rel = fmtRelativeAge(it.createdAt);
    const timeStr = exact && rel ? `${exact} · ${rel}` : (exact || rel);
    const cardClass = it.kind === "dialogue" ? "feed-dialogue" : it.kind === "channel" ? "feed-channel" : it.kind === "build" ? "feed-build" : it.lifeKind === "curveball" ? "feed-curveball" : it.lifeKind === "competition" ? "feed-competition" : it.kind === "life" ? "feed-life" : "";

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
  }).join("") : `<section class="card"><p class="feed-summary">${filter === "thoughts" ? "No inner thoughts recorded yet." : "Waiting for village activity…"}</p></section>`;

  const storyHtml = filter === "all" ? renderStorySoFarHtml() + renderFirstsStripHtml() + renderCatchupHtml() : "";
  els.drawerBody.innerHTML = v3FeedFiltersHtml() + storyHtml + feedHtml;
  v3BindFeedFilters();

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
  else if (name === "intel") { renderIntelDrawer(); v3LoadIntel(v3IntelKey()); }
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

  v3ConnectSSE(es);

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
  state.v35Curveball = st.active_curveball || st.village?.active_curveball || null;
  state.v35Competition = st.active_competition || st.village?.active_competition || null;
  state.v37DirectorSummary = st.director || st.village?.director || null;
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
  v3WireDom();
  v3Bootstrap();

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

/* Transovo World v3 UI — Season & Rhythm strip, Mind / Growth profile tabs,
   Live Feed filters, and the Village Intelligence drawer.
   Data: one-shot fetches on load, on tab click, or on SSE push. ZERO polling. */

const V3_FEED_FILTERS = [
  ["all", "All"],
  ["dialogue", "Dialogue"],
  ["thoughts", "Inner Thoughts"],
  ["life", "Life & Twists"],
  ["chronicle", "Chronicle"],
];

const V3_INTEL_TABS = [
  ["life", "Life"],
  ["businesses", "Businesses"],
  ["relationships", "Relations"],
  ["social", "Events"],
  ["knowledge", "Knowledge"],
];

const V3_KNOWLEDGE_TABS = [
  ["playbook", "Failure Playbook"],
  ["negative", "Negative Results"],
  ["lessons", "Lessons"],
  ["reviews", "Sealed Reviews"],
  ["audit", "Weekly Audit"],
];

const V3_PROFILE_TABS = [
  ["overview", "Overview"],
  ["mind", "Inner Thoughts"],
  ["growth", "Growth"],
];

const V3_AXIS_LABELS = {
  assertiveness: "Assertiveness",
  collaboration: "Collaboration",
  curiosity_breadth: "Curiosity breadth",
  rigor_vs_speed: "Rigor vs. speed",
  risk_appetite: "Risk appetite",
  skepticism: "Skepticism",
};

const V3_CONTEXT_LABELS = {
  work_turn: "Working",
  social_turn: "Social",
  reflection: "Reflecting",
  fallback_tick_thought: "Thinking",
  sleep: "Resting",
  journal: "Journaling",
};

function v3InitState() {
  Object.assign(state, {
    v3Season: null,
    v3Rhythm: null,
    v3Seasons: [],
    v3Thoughts: [],
    v3FeedFilter: "all",
    v3ProfileTab: "overview",
    v3Mind: new Map(),
    v3Personality: new Map(),
    v3IntelTab: "relationships",
    v3KnowledgeTab: "playbook",
    v3Intel: { life: null, businesses: null, curveballs: null, competitions: null, relationships: null, social: null, playbook: null, negative: null, lessons: null, reviews: null, audit: null },
    v3IntelLoading: new Set(),
    v3SeasonLoadedAt: 0,
    v35Life: null,
    v35Curveball: state.v35Curveball || null,
    v35Competition: state.v35Competition || null,
    v35LifeLoadedAt: 0,
    v37Businesses: null,
    v37BusinessesLoadedAt: 0,
    v37DirectorSummary: null,
    v37DirectorAuthorized: false,
    v37DirectorData: null,
    v37DirectorSelectedInh: null,
    v37RelFilterId: "all",
    v37RelShowAll: false,
  });
}

async function v3GetJson(path) {
  try {
    const res = await fetch(API_BASE + path, { headers: { Accept: "application/json" }, cache: "no-store" });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function v3Name(id) {
  return getInhabitant(id)?.name || (id ? String(id).charAt(0).toUpperCase() + String(id).slice(1) : "Village");
}

function v3Color(id) {
  return getInhabitant(id)?.accent_color || "#64748B";
}

function v3FmtDayTime(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("en-US", {
      timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    }) + " ET";
  } catch { return ""; }
}

function v3Num(n, fallback = 0) {
  const x = Number(n);
  return Number.isFinite(x) ? x : fallback;
}

function v3Clamp(n) { return Math.max(0, Math.min(100, v3Num(n))); }

function v3TitleCase(s) {
  return String(s || "").replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function v3Empty(title, body) {
  return `<div class="v3-empty"><div class="v3-empty-title">${esc(title)}</div><p>${esc(body)}</p></div>`;
}

function v3Loading(label) {
  return `<div class="v3-empty"><div class="v3-shimmer"></div><p>${esc(label)}</p></div>`;
}

/* ---------------- Season & Rhythm strip ---------------- */

function v3CountdownText(endsAt) {
  const end = new Date(endsAt || 0).getTime();
  if (!end) return "";
  const diff = end - Date.now();
  if (diff <= 0) return "Ended";
  const s = Math.floor(diff / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return d > 0 ? `${d}d ${pad(h)}h ${pad(m)}m ${pad(sec)}s` : `${pad(h)}h ${pad(m)}m ${pad(sec)}s`;
}

function v3TickCountdown() {
  const el = document.getElementById("v3-countdown");
  if (el) {
    const endsAt = state.v3Season?.ends_at;
    el.textContent = endsAt ? v3CountdownText(endsAt) : "—";
  }
  const cbEl = document.getElementById("v35-cb-countdown");
  if (cbEl) {
    const exp = state.v35Curveball?.expires_at;
    cbEl.textContent = exp ? v3CountdownText(exp) : "—";
  }
  const compEl = document.getElementById("v35-comp-countdown");
  if (compEl) {
    const end = state.v35Competition?.ends_at;
    compEl.textContent = end ? v3CountdownText(end) : "—";
  }
  for (const cd of document.querySelectorAll("[data-v35-countdown]")) {
    const ts = cd.getAttribute("data-v35-countdown");
    cd.textContent = ts ? v3CountdownText(ts) : "—";
  }
}

function v3RenderSeasonStrip() {
  const strip = document.getElementById("v3-season-strip");
  if (!strip) return;
  const season = state.v3Season;
  const rhythm = state.v3Rhythm;
  if (!season && !rhythm) { strip.classList.add("hidden"); return; }
  strip.classList.remove("hidden");

  const seasonHtml = season ? `
    <span class="v3-season-main" title="${esc(season.description || "")}">
      <span class="v3-season-kicker">Season #${esc(season.season_number ?? "")}</span>
      <span class="v3-season-domain">${esc(season.domain_tag || "")}</span>
      <span class="v3-season-sep">—</span>
      <span class="v3-season-title">${esc(season.title || "")}</span>
    </span>
    <span class="v3-season-meta" title="Time left in this season">
      <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><circle cx="8" cy="8.5" r="6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 5.2v3.5l2.2 1.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
      <span id="v3-countdown" class="v3-countdown">—</span>
    </span>
    <span class="v3-season-meta v3-prize" title="Season prize pool">🏆 ${esc(v3Num(season.prize_pool_credits))} cr</span>
    <span class="v3-season-progress" title="Season progress">
      <span class="v3-progress-track"><span class="v3-progress-fill" style="width:${v3Clamp(season.pct)}%"></span></span>
      <span class="v3-progress-label">${esc(v3Num(season.current_count))}/${esc(v3Num(season.target_count))}</span>
    </span>` : "";

  const rhythmHtml = rhythm ? `
    <span class="v3-rhythm" title="${esc(rhythm.bonus || "")}">
      <span class="v3-live-dot" aria-hidden="true"></span>
      <span class="v3-rhythm-label">${esc(rhythm.label || "Village rhythm")}</span>
      <span class="v3-rhythm-window">${esc(rhythm.window_et || "")}</span>
    </span>` : "";

  strip.innerHTML = seasonHtml + rhythmHtml;
  v3TickCountdown();
}

async function v3LoadSeason() {
  const data = await v3GetJson("/seasons");
  state.v3SeasonLoadedAt = Date.now();
  if (data) {
    state.v3Season = data.active || null;
    state.v3Rhythm = data.rhythm_window || null;
    state.v3Seasons = Array.isArray(data.seasons) ? data.seasons : [];
  }
  v3RenderSeasonStrip();
}

/* ---------------- Inner thoughts (feed) ---------------- */

function v3ThoughtItem(t) {
  return {
    key: `th-${t.id}`,
    kind: "thought",
    category: "Inner Thought",
    catClass: "cat-thought",
    fromId: t.inhabitant_id,
    toId: null,
    quote: "",
    thought: t.thought || "",
    contextType: t.context_type || "",
    publicAction: t.public_action || "",
    title: "",
    summary: "",
    createdAt: t.created_at,
  };
}

async function v3LoadThoughts() {
  const ids = state.inhabitants.map((x) => x.id).filter(Boolean);
  const results = await Promise.all(ids.map((id) => v3GetJson(`/inhabitants/${encodeURIComponent(id)}/mind?limit=12`)));
  const byId = new Map(state.v3Thoughts.map((t) => [String(t.id), t]));
  results.forEach((r) => {
    if (r && Array.isArray(r.thoughts)) for (const t of r.thoughts) if (t && t.id != null) byId.set(String(t.id), t);
  });
  state.v3Thoughts = [...byId.values()];
}

function v3FeedFiltersHtml() {
  return `<div class="v3-feed-filters" role="tablist" aria-label="Live Feed filters">
    ${V3_FEED_FILTERS.map(([k, label]) => `<button class="v3-filter-pill ${state.v3FeedFilter === k ? "active" : ""}" data-v3-feed-filter="${k}" type="button" role="tab" aria-selected="${state.v3FeedFilter === k}">${esc(label)}</button>`).join("")}
  </div>`;
}

function v3ThoughtCardHtml(it) {
  const exact = fmtShortTime(it.createdAt);
  const rel = fmtRelativeAge(it.createdAt);
  const timeStr = exact && rel ? `${exact} · ${rel}` : (exact || rel);
  const mode = it.contextType ? (V3_CONTEXT_LABELS[it.contextType] || v3TitleCase(it.contextType)) : "";
  const raw = it.thought || "";
  const isLong = raw.length > 280;
  const expanded = state.expandedFeedIds.has(it.key);
  const shown = isLong && !expanded ? raw.slice(0, 278).trimEnd() + "…" : raw;
  return `
    <article class="feed-card v3-thought-card" style="--v3-accent:${esc(v3Color(it.fromId))}">
      <div class="feed-meta">
        <div class="feed-actors">
          ${actorChipHtml(it.fromId)}
          <span class="v3-thought-tag">💭 Inner thought</span>
        </div>
        <div class="feed-right">
          ${mode ? `<span class="feed-cat cat-thought">${esc(mode)}</span>` : ""}
          <span class="feed-time">${esc(timeStr)}</span>
        </div>
      </div>
      <blockquote class="v3-thought-text">“${esc(shown)}”</blockquote>
      ${it.publicAction ? `<div class="v3-thought-foot">Then did: <span>${esc(v3TitleCase(it.publicAction))}</span></div>` : ""}
      ${isLong ? `<button class="feed-expand" data-expand="${esc(it.key)}" type="button">${expanded ? "Show less" : "Read full thought"}</button>` : ""}
    </article>`;
}

function v3BindFeedFilters() {
  for (const btn of els.drawerBody.querySelectorAll("[data-v3-feed-filter]")) {
    btn.addEventListener("click", async () => {
      state.v3FeedFilter = btn.dataset.v3FeedFilter;
      renderFeedDrawer();
      if (state.v3FeedFilter === "thoughts" || state.v3FeedFilter === "all") {
        await v3LoadThoughts();
        if (state.activeDrawer === "feed") renderFeedDrawer();
      }
    });
  }
}

/* ---------------- Profile: Mind & Growth tabs ---------------- */

function v3ProfileTabsHtml() {
  return `<div class="v3-profile-tabs" role="tablist" aria-label="Inhabitant profile views">
    ${V3_PROFILE_TABS.map(([k, label]) => `<button class="v3-ptab ${state.v3ProfileTab === k ? "active" : ""}" data-v3-ptab="${k}" type="button" role="tab" aria-selected="${state.v3ProfileTab === k}">${esc(label)}</button>`).join("")}
  </div>`;
}

function v3BindProfileTabs(id) {
  for (const btn of els.drawerBody.querySelectorAll("[data-v3-ptab]")) {
    btn.addEventListener("click", () => v3SelectProfileTab(id, btn.dataset.v3Ptab));
  }
  for (const btn of els.drawerBody.querySelectorAll("[data-open-profile]")) {
    const pid = btn.dataset.openProfile;
    if (pid && getInhabitant(pid)) btn.addEventListener("click", () => openInhabitantProfile(pid, true));
  }
  for (const btn of els.drawerBody.querySelectorAll("[data-v37-rel-filter]")) {
    btn.addEventListener("click", () => {
      state.v37RelFilterId = btn.dataset.v37RelFilter || "all";
      state.v37RelShowAll = false;
      renderIntelDrawer();
    });
  }
  const relMore = els.drawerBody.querySelector("[data-v37-rel-more]");
  if (relMore) {
    relMore.addEventListener("click", () => {
      state.v37RelShowAll = true;
      renderIntelDrawer();
    });
  }
}

async function v3SelectProfileTab(id, tab) {
  state.v3ProfileTab = tab;
  renderProfileDrawer();
  if (tab === "mind") {
    const data = await v3GetJson(`/inhabitants/${encodeURIComponent(id)}/mind?limit=40`);
    if (data) state.v3Mind.set(id, data);
    else if (!state.v3Mind.has(id)) state.v3Mind.set(id, { thoughts: [], unavailable: true });
  } else if (tab === "growth") {
    const data = await v3GetJson(`/inhabitants/${encodeURIComponent(id)}/personality`);
    if (data) state.v3Personality.set(id, data);
    else if (!state.v3Personality.has(id)) state.v3Personality.set(id, { unavailable: true });
  }
  if (state.activeDrawer === "profile" && state.selectedId === id && state.v3ProfileTab === tab) renderProfileDrawer();
}

function v3MindHtml(inh) {
  const data = state.v3Mind.get(inh.id);
  const detail = state.inhabitantDetails.get(inh.id);
  const thoughts = (data?.thoughts && data.thoughts.length ? data.thoughts : detail?.latest_thoughts) || [];
  const head = `<section class="v3-section-head">
      <div>
        <div class="v3-kicker">Private inner monologue</div>
        <h3 class="v3-h3">How ${esc(inh.name)} is thinking</h3>
      </div>
      <span class="chip">${esc(data?.total ?? thoughts.length)} thoughts</span>
    </section>`;
  if (!data && !thoughts.length) return head + v3Loading(`Reading ${inh.name}'s recent thoughts…`);
  if (!thoughts.length) return head + v3Empty("No inner thoughts yet", `${inh.name}'s private thoughts will appear here as they work, talk, and reflect.`);
  const cards = thoughts.map((t) => {
    const mode = t.context_type ? (V3_CONTEXT_LABELS[t.context_type] || v3TitleCase(t.context_type)) : "";
    const quote = t.public_quote || t.private_vs_public?.public_quote || "";
    return `<article class="v3-mind-card" style="--v3-accent:${esc(inh.accent_color || "#6366F1")}">
      <div class="v3-mind-meta">
        <span class="v3-mind-time">${esc(v3FmtDayTime(t.created_at))}</span>
        <span class="v3-mind-pills">
          ${mode ? `<span class="chip chip-accent">${esc(mode)}</span>` : ""}
          ${t.activity_id != null ? `<span class="chip">Tick #${esc(t.activity_id)}</span>` : ""}
        </span>
      </div>
      <blockquote class="v3-thought-text">“${esc(t.thought || "")}”</blockquote>
      ${t.public_action ? `<div class="v3-thought-foot">Public action: <span>${esc(v3TitleCase(t.public_action))}</span></div>` : ""}
      ${quote ? `<div class="v3-thought-foot">Said aloud: <span>“${esc(quote)}”</span></div>` : ""}
    </article>`;
  }).join("");
  return head + `<p class="v3-note">Newest first · private thoughts, shown so you can see whether ${esc(inh.name)}'s thinking is shifting.</p><div class="v3-mind-list">${cards}</div>`;
}

function v3SeedInfo(seed, cast) {
  const first = String(seed || "").split("\n").find((l) => l.trim().startsWith("#")) || "";
  const m = first.match(/\(([A-Z]{4})\s*[—-]\s*([^)]+)\)/);
  return { mbti: m?.[1] || cast?.mbti || "MBTI", archetype: (m?.[2] || cast?.mbti_archetype || "").trim() };
}

function v3GrowthHtml(inh) {
  const p = state.v3Personality.get(inh.id);
  const detail = state.inhabitantDetails.get(inh.id);
  const profile = p && !p.unavailable ? p : detail?.personality;
  const cast = inh.casting || {};
  if (!profile) {
    if (p?.unavailable) return v3Empty("Personality unavailable", "Couldn't load this inhabitant's growth profile right now.");
    return v3Loading(`Loading ${inh.name}'s growth & personality…`);
  }
  const seed = v3SeedInfo(profile.layer1_immutable_seed, cast);
  const traits = Array.isArray(profile.layer2_traits) ? profile.layer2_traits : [];
  const turning = Array.isArray(profile.turning_points) ? profile.turning_points : [];
  const cred = Array.isArray(detail?.domain_credibility) ? detail.domain_credibility : [];
  const curiosity = Array.isArray(detail?.curiosity_items) ? detail.curiosity_items : [];

  const seedHtml = `<section class="v3-seed-card">
      <div class="v3-seed-badge">${esc(seed.mbti)}</div>
      <div class="v3-seed-body">
        <div class="v3-kicker">Starting Temperament · pinned seed</div>
        <div class="v3-seed-title">${esc(seed.mbti)}${seed.archetype ? " · " + esc(seed.archetype) : ""}</div>
        <div class="chip-row">${(cast.temperament_traits || []).map((t) => `<span class="chip">${esc(t)}</span>`).join("")}</div>
      </div>
    </section>`;

  const traitsHtml = `<section class="card">
      <div class="card-title"><span>Evolving Trait Axes</span><span class="chip">0–100 · change from seed</span></div>
      ${traits.length ? traits.map((t) => {
        const cur = v3Clamp(t.current);
        const base = v3Clamp(t.baseline);
        const delta = Number((v3Num(t.net_shift, v3Num(t.current) - v3Num(t.baseline))).toFixed(1));
        const dCls = delta > 0 ? "up" : delta < 0 ? "down" : "flat";
        const dTxt = delta > 0 ? `+${delta}` : delta < 0 ? `${delta}` : "±0";
        return `<div class="v3-trait">
          <div class="v3-trait-head"><span>${esc(V3_AXIS_LABELS[t.axis] || v3TitleCase(t.axis))}</span><span class="v3-trait-vals"><strong>${Math.round(cur)}</strong><span class="v3-delta ${dCls}">${esc(dTxt)}</span></span></div>
          <div class="v3-trait-track"><div class="v3-trait-fill" style="width:${cur}%"></div><div class="v3-trait-seed" style="left:${base}%" title="Seed baseline ${Math.round(base)}"></div></div>
        </div>`;
      }).join("") : `<p class="v3-note">Trait axes not recorded yet.</p>`}
      <p class="v3-note">The thin marker shows each trait's starting seed value.</p>
    </section>`;

  const turningHtml = `<section class="card">
      <div class="card-title"><span>Turning Points</span><span class="chip">${turning.length}</span></div>
      ${turning.length ? `<ol class="v3-timeline">${turning.map((tp) => {
        const d = v3Num(tp.delta);
        return `<li class="v3-tl-item">
          <span class="v3-tl-dot"></span>
          <div class="v3-tl-body">
            <div class="v3-tl-head"><span>${esc(V3_AXIS_LABELS[tp.axis] || v3TitleCase(tp.axis))}</span><span class="v3-delta ${d > 0 ? "up" : d < 0 ? "down" : "flat"}">${d > 0 ? "+" : ""}${esc(d)}</span></div>
            <p>${esc(tp.summary || "")}</p>
            <span class="v3-tl-time">${esc(v3FmtDayTime(tp.created_at))}${tp.old_value != null && tp.new_value != null ? ` · ${esc(Math.round(v3Num(tp.old_value)))} → ${esc(Math.round(v3Num(tp.new_value)))}` : ""}</span>
          </div>
        </li>`;
      }).join("")}</ol>` : v3Empty("No turning points yet", "Lived experiences that nudge a trait will be logged here, append-only.")}
    </section>`;

  const credHtml = `<section class="card">
      <div class="card-title"><span>Domain Credibility</span></div>
      ${cred.length ? `<div class="v3-cred-grid">${cred.map((c) => `<div class="v3-cred" title="${esc(c.last_evidence || "")}">
          <div class="v3-cred-top"><span>${esc(v3TitleCase(c.domain))}</span><strong>${Math.round(v3Num(c.score))}</strong></div>
          <div class="v3-trait-track"><div class="v3-trait-fill v3-cred-fill" style="width:${v3Clamp(c.score)}%"></div></div>
          <span class="v3-cred-sub">${esc(v3Num(c.evidence_count))} evidence</span>
        </div>`).join("")}</div>` : `<p class="v3-note">No domain credibility recorded yet.</p>`}
    </section>`;

  const curHtml = `<section class="card">
      <div class="card-title"><span>Curiosity Queue</span><span class="chip">${curiosity.length}</span></div>
      ${curiosity.length ? `<div class="item-list">${curiosity.map((c) => `<div class="list-item v3-curio">
          <div class="list-item-head"><span>${esc(c.title)}</span><span class="chip">${esc(v3TitleCase(c.kind || "hobby"))}</span></div>
          ${c.note ? `<p>${esc(c.note)}</p>` : ""}
          <span class="v3-curio-status">${esc(v3TitleCase(c.status || "queued"))}</span>
        </div>`).join("")}</div>` : `<p class="v3-note">Nothing in the curiosity queue yet.</p>`}
    </section>`;

  return seedHtml + traitsHtml + turningHtml + credHtml + curHtml;
}

/* ---------------- Village Intelligence drawer ---------------- */

function v3IntelTabsHtml() {
  return `<div class="v3-intel-tabs" role="tablist" aria-label="Village intelligence views">
    ${V3_INTEL_TABS.map(([k, label]) => `<button class="v3-itab ${state.v3IntelTab === k ? "active" : ""}" data-v3-itab="${k}" type="button" role="tab">${esc(label)}</button>`).join("")}
  </div>`;
}

function v3RelMetric(label, value, cls) {
  return `<div class="v3-rel-metric"><span>${esc(label)}</span><div class="v3-trait-track"><div class="v3-trait-fill ${cls}" style="width:${v3Clamp(value)}%"></div></div><strong>${Math.round(v3Num(value))}</strong></div>`;
}

function v3RelationshipsHtml() {
  const data = state.v3Intel.relationships;
  if (!data) return v3Loading("Loading village relationships…");
  const rels = Array.isArray(data.relationships) ? data.relationships : [];
  if (!rels.length) return v3Empty("No relationships yet", "Directional trust, respect, and familiarity between inhabitants will appear here.");
  const ids = state.inhabitants.map((x) => x.id);
  const allGroups = ids.length ? ids : [...new Set(rels.map((r) => r.from_id))];
  const filterId = state.v37RelFilterId || "all";
  const filterBar = allGroups.length > 5
    ? `<div class="v37-rel-filter-row" role="group" aria-label="Filter relationships by inhabitant">
        <button class="v37-rel-filter-btn ${filterId === "all" ? "active" : ""}" data-v37-rel-filter="all" type="button">All (${rels.length})</button>
        ${allGroups.map((gid) => `<button class="v37-rel-filter-btn ${filterId === gid ? "active" : ""}" data-v37-rel-filter="${esc(gid)}" type="button">${esc(v3Name(gid))}</button>`).join("")}
      </div>`
    : "";
  const activeGroups = filterId === "all"
    ? (state.v37RelShowAll || allGroups.length <= 6 ? allGroups : allGroups.slice(0, 6))
    : allGroups.filter((g) => g === filterId);
  const showMoreBtn = filterId === "all" && !state.v37RelShowAll && allGroups.length > 6
    ? `<div style="text-align:center;margin-top:8px"><button class="v37-preset-btn" data-v37-rel-more="1" type="button">Show all ${allGroups.length} inhabitants (${rels.length} relationships)</button></div>`
    : "";
  return filterBar + `<p class="v3-note">${rels.length} directional relationships · how each inhabitant sees each neighbor. Warmth and tension are the village's live relationship scores.</p>` + activeGroups.map((gid) => {
    const rawRows = rels.filter((r) => r.from_id === gid);
    const rows = (filterId === "all" && allGroups.length > 6 && !state.v37RelShowAll)
      ? [...rawRows].sort((a, b) => (Math.abs(v3Num(b.warmth, 50) - 50) + v3Num(b.tension, 0) + v3Num(b.rivalry, 0) + v3Num(b.romance, 0)) - (Math.abs(v3Num(a.warmth, 50) - 50) + v3Num(a.tension, 0) + v3Num(a.rivalry, 0) + v3Num(a.romance, 0))).slice(0, 6)
      : rawRows;
    if (!rows.length) return "";
    return `<section class="card v3-rel-group">
      <div class="card-title"><span><span class="actor-dot" style="background:${esc(v3Color(gid))}"></span> ${esc(v3Name(gid))}'s view</span></div>
      <div class="v3-rel-list">${rows.map((r) => {
        const warmth = r.warmth != null ? r.warmth : r.familiarity;
        const tension = r.tension != null ? v3Num(r.tension) : Math.min(100, v3Num(r.disagreements) * 20);
        const relStatus = String(r.status || "acquaintances").toLowerCase();
        const statusCls = relStatus.includes("dat") ? "v35-status-dating" : relStatus.includes("crush") ? "v35-status-crush" : relStatus.includes("friend") ? "v35-status-friends" : relStatus.includes("rival") ? "v35-status-rivals" : relStatus.includes("tense") ? "v35-status-tense" : "v35-status-neutral";
        const romance = v3Num(r.romance, 0);
        const rivalry = v3Num(r.rivalry, 0);
        return `<div class="v3-rel-card">
          <div class="v3-rel-head">
            <span class="v3-rel-pair">${actorChipHtml(r.from_id)}<span class="actor-arrow">→</span>${actorChipHtml(r.to_id)}</span>
            <span class="v35-rel-badges">
              <span class="v35-rel-status ${statusCls}">${esc(v3TitleCase(relStatus))}</span>
              ${r.label ? `<span class="chip chip-accent">${esc(r.label)}</span>` : ""}
            </span>
          </div>
          <div class="v3-rel-metrics">
            ${v3RelMetric("Trust", r.trust, "v3-fill-trust")}
            ${v3RelMetric("Respect", r.respect, "v3-fill-respect")}
            ${v3RelMetric("Warmth", warmth, "v3-fill-warmth")}
            ${v3RelMetric("Tension", tension, "v3-fill-tension")}
            ${v3RelMetric("Romance", romance, "v3-fill-romance")}
            ${v3RelMetric("Rivalry", rivalry, "v3-fill-rivalry")}
          </div>
          ${r.last_interaction_note ? `<p class="v3-rel-note">${esc(r.last_interaction_note)}</p>` : ""}
          <div class="v3-rel-foot">${esc(v3Num(r.collaborations))} collaborations · ${esc(v3Num(r.disagreements))} disagreements</div>
        </div>`;
      }).join("")}</div>
    </section>`;
  }).join("") + showMoreBtn;
}

function v3SocialHtml() {
  const data = state.v3Intel.social;
  if (!data) return v3Loading("Loading social events…");
  const events = Array.isArray(data.events) ? data.events : [];
  if (!events.length) return v3Empty("No social events yet", "Town halls, debates, showcases, and collaborations will show up here once inhabitants host them.");
  return `<div class="item-list">${events.map((e) => `<div class="list-item v3-social">
      <div class="list-item-head"><span>${esc(e.title || "Social event")}</span><span class="chip chip-accent">${esc(v3TitleCase(e.kind || "event"))}</span></div>
      ${e.description ? `<p>${esc(e.description)}</p>` : ""}
      <div class="v3-social-foot">${actorChipHtml(e.host_id)}<span>${esc(v3TitleCase(e.zone || ""))}</span><span>${esc(v3FmtDayTime(e.scheduled_for || e.created_at))}</span><span class="chip">${esc(v3TitleCase(e.status || ""))}</span></div>
      ${Array.isArray(e.rsvps) && e.rsvps.length ? `<div class="chip-row">${e.rsvps.map((x) => `<span class="chip">${esc(v3Name(x.inhabitant_id))} · ${esc(x.status || "")}</span>`).join("")}</div>` : ""}
    </div>`).join("")}</div>`;
}

function v3KnowledgeHtml() {
  const sub = state.v3KnowledgeTab;
  const tabs = `<div class="v3-subtabs" role="tablist" aria-label="Village knowledge">${V3_KNOWLEDGE_TABS.map(([k, l]) => `<button class="v3-subtab ${sub === k ? "active" : ""}" data-v3-ktab="${k}" type="button" role="tab">${esc(l)}</button>`).join("")}</div>`;
  const d = state.v3Intel[sub];
  let body = "";
  const pct = (x) => Math.round(v3Num(x) * (v3Num(x) <= 1 ? 100 : 1));
  if (!d) body = v3Loading("Loading village knowledge…");
  else if (sub === "playbook") {
    const rows = d.entries || [];
    body = rows.length ? `<div class="item-list">${rows.map((e) => `<div class="list-item v3-know">
        <div class="list-item-head">${actorChipHtml(e.inhabitant_id)}<span class="chip">${esc(e.domain_tag || "general")}</span></div>
        <p><strong>When</strong> ${esc(e.when_condition)}</p>
        <p><strong>Do</strong> ${esc(e.do_action)}</p>
        <p><strong>Because</strong> ${esc(e.because_failure)}</p>
        <span class="v3-tl-time">${e.retest_passed ? "✓ Retest passed" : "Retest pending"} · ${esc(v3FmtDayTime(e.created_at))}</span>
      </div>`).join("")}</div>` : v3Empty("Playbook is empty", "Contrastive rules learned from verified failures (when → do → because) will be appended here.");
  } else if (sub === "negative") {
    const rows = d.entries || [];
    body = rows.length ? `<div class="item-list">${rows.map((e) => `<div class="list-item v3-know">
        <div class="list-item-head">${actorChipHtml(e.inhabitant_id)}<span class="chip">${esc(e.domain_tag || "general")}</span></div>
        <p><strong>Hypothesis</strong> ${esc(e.hypothesis)}</p>
        <p><strong>Approach</strong> ${esc(e.approach)}</p>
        <p><strong>What failed</strong> ${esc(e.failure_summary)}</p>
        <span class="v3-tl-time">${esc(v3FmtDayTime(e.created_at))}</span>
      </div>`).join("")}</div>` : v3Empty("No negative results yet", "Approaches that were tried and didn't work are archived here so nobody repeats them.");
  } else if (sub === "lessons") {
    const rows = d.lessons || [];
    body = rows.length ? `<div class="item-list">${rows.map((e) => `<div class="list-item v3-know">
        <div class="list-item-head">${actorChipHtml(e.author_id)}<span class="chip">${esc(e.skill_slug || e.domain_tag || "")}</span></div>
        <p><strong>What failed first</strong> ${esc(e.what_failed_first)}</p>
        <p><strong>The trick</strong> ${esc(e.the_trick)}</p>
        <p><strong>When not to use</strong> ${esc(e.when_not_to_use)}</p>
        <span class="v3-tl-time">${esc(v3Num(e.teach_back_count))} teach-backs · ${esc(v3FmtDayTime(e.created_at))}</span>
      </div>`).join("")}</div>` : v3Empty("No lessons yet", "Lessons and teach-backs written by inhabitants will appear here.");
  } else if (sub === "reviews") {
    const rows = d.reviews || [];
    const m = d.metrics || {};
    const metrics = `<div class="stat-grid v3-review-metrics">
        <div class="stat-box"><div class="stat-label">Reviews</div><div class="stat-val">${esc(v3Num(m.total_reviews))}</div></div>
        <div class="stat-box"><div class="stat-label">Unsealed</div><div class="stat-val">${esc(v3Num(m.unsealed_count))}</div></div>
        <div class="stat-box"><div class="stat-label">Dissent rate</div><div class="stat-val">${pct(m.dissent_rate)}%</div></div>
        <div class="stat-box"><div class="stat-label">Private vs public gap</div><div class="stat-val">${esc(v3Num(m.private_vs_public_gap))}</div></div>
      </div>`;
    body = metrics + (rows.length ? `<div class="item-list">${rows.map((e) => `<div class="list-item v3-know">
        <div class="list-item-head"><span>${actorChipHtml(e.reviewer_id)} <span class="actor-arrow">reviewed</span> ${actorChipHtml(e.author_id)}</span><span class="chip ${e.sealed ? "" : "chip-green"}">${e.sealed ? "🔒 Sealed" : esc(v3TitleCase(e.post_unseal_verdict || e.verdict || "Unsealed"))}</span></div>
        <p><strong>Target</strong> ${esc(v3TitleCase(e.target_type))} · ${esc(e.target_id)}</p>
        ${e.sealed ? `<p class="v3-note">Verdict and strongest objection stay sealed until the review is unsealed.</p>` : `<p><strong>Verdict</strong> ${esc(v3TitleCase(e.verdict))}</p><p><strong>Strongest objection</strong> ${esc(e.strongest_objection)}</p>${e.post_unseal_note ? `<p>${esc(e.post_unseal_note)}</p>` : ""}`}</div>`).join("")}</div>` : v3Empty("No sealed reviews yet", "Sealed-first dissent reviews will appear here; contents stay hidden until unsealed."));
  } else if (sub === "audit") {
    const a = d.latest;
    if (!a) body = v3Empty("No weekly audit yet", "The Weekly Growth Audit will appear here after its first run.");
    else {
      const m = a.metrics || {};
      const interviews = Array.isArray(a.interviews) ? a.interviews : [];
      const micro = Array.isArray(a.microtasks) ? a.microtasks : [];
      body = `<section class="card">
          <div class="card-title"><span>Weekly Growth Audit · ${esc(a.week_key || "")}</span><span class="chip">${esc(v3FmtDayTime(a.created_at))}</span></div>
          <p class="v3-audit-summary">${esc(a.summary || "")}</p>
          <div class="stat-grid">
            <div class="stat-box"><div class="stat-label">Micro-tasks passed</div><div class="stat-val">${esc(v3Num(m.microtask_passed))} / ${esc(v3Num(m.microtask_total))}</div></div>
            <div class="stat-box"><div class="stat-label">Skill domains</div><div class="stat-val">${esc(v3Num(m.skill_domain_diversity?.distinct_domains))}</div></div>
            <div class="stat-box"><div class="stat-label">Turning points</div><div class="stat-val">${esc(v3Num(m.personality_drift_summary?.total_turning_points))}</div></div>
            <div class="stat-box"><div class="stat-label">Review dissent</div><div class="stat-val">${pct(m.review_dissent_rate)}%</div></div>
          </div>
        </section>
        ${micro.length ? `<section class="card"><div class="card-title"><span>Held-out Micro-tasks</span></div><div class="item-list">${micro.map((t) => `<div class="list-item"><div class="list-item-head"><span>${actorChipHtml(t.inhabitant_id)} ${esc(v3TitleCase(t.task_id))}</span><span class="chip ${t.passed ? "chip-green" : ""}">${t.passed ? "Passed" : "Not passed"}</span></div>${t.note ? `<p>${esc(t.note)}</p>` : ""}</div>`).join("")}</div></section>` : ""}
        ${interviews.length ? `<section class="card"><div class="card-title"><span>Growth Interviews</span></div><div class="item-list">${interviews.map((iv) => `<div class="list-item"><div class="list-item-head">${actorChipHtml(iv.inhabitant_id, iv.name)}</div>${(iv.answers || []).map((qa) => `<p><strong>${esc(qa.question || "")}</strong><br>${esc(qa.answer || "")}</p>`).join("")}</div>`).join("")}</div></section>` : ""}`;
    }
  }
  return tabs + body;
}

const V3_INTEL_PATHS = {
  life: "/life",
  businesses: "/businesses",
  curveballs: "/curveballs",
  competitions: "/competitions",
  relationships: "/relationships",
  social: "/social-events",
  playbook: "/playbook",
  negative: "/negative-results",
  lessons: "/lessons",
  reviews: "/reviews",
  audit: "/audit/weekly",
};

function v3IntelKey() {
  if (state.v3IntelTab === "life") return "life";
  if (state.v3IntelTab === "businesses") return "businesses";
  return state.v3IntelTab === "relationships" ? "relationships" : state.v3IntelTab === "social" ? "social" : state.v3KnowledgeTab;
}

async function v3LoadIntel(key) {
  if (key === "life") {
    await v35LoadLifeBundle();
    if (state.activeDrawer === "intel" && state.v3IntelTab === "life") renderIntelDrawer();
    return;
  }
  if (key === "businesses") {
    await v37LoadBusinesses();
    if (state.activeDrawer === "intel" && state.v3IntelTab === "businesses") renderIntelDrawer();
    return;
  }
  if (state.v3IntelLoading.has(key)) return;
  state.v3IntelLoading.add(key);
  const data = await v3GetJson(V3_INTEL_PATHS[key]);
  state.v3IntelLoading.delete(key);
  state.v3Intel[key] = data || (key === "reviews" ? { reviews: [], metrics: {} } : {});
  if (state.activeDrawer === "intel" && v3IntelKey() === key) renderIntelDrawer();
}

function renderIntelDrawer() {
  els.drawerTitle.textContent = "Village Intelligence";
  els.drawerSubtitle.textContent = "Twists, contests, life, relationships & village knowledge";
  let body = "";
  if (state.v3IntelTab === "life") body = v35LifeIntelHtml();
  else if (state.v3IntelTab === "businesses") body = v37BusinessesHtml();
  else if (state.v3IntelTab === "relationships") body = v3RelationshipsHtml();
  else if (state.v3IntelTab === "social") body = v3SocialHtml();
  else body = v3KnowledgeHtml();
  els.drawerBody.innerHTML = v3IntelTabsHtml() + body;
  for (const b of els.drawerBody.querySelectorAll("[data-v3-itab]")) {
    b.addEventListener("click", () => { state.v3IntelTab = b.dataset.v3Itab; renderIntelDrawer(); v3LoadIntel(v3IntelKey()); });
  }
  for (const b of els.drawerBody.querySelectorAll("[data-v3-ktab]")) {
    b.addEventListener("click", () => { state.v3KnowledgeTab = b.dataset.v3Ktab; renderIntelDrawer(); v3LoadIntel(v3IntelKey()); });
  }
  for (const btn of els.drawerBody.querySelectorAll("[data-open-profile]")) {
    const pid = btn.dataset.openProfile;
    if (pid && getInhabitant(pid)) btn.addEventListener("click", () => openInhabitantProfile(pid, true));
  }
}

function v3OpenIntel(tab) {
  if (tab) state.v3IntelTab = tab;
  openDrawer("intel", true);
}

/* ---------------- Wiring ---------------- */

function v3WireDom() {
  const strip = document.getElementById("v3-season-strip");
  if (strip) {
    strip.addEventListener("click", () => v3OpenIntel("knowledge"));
    strip.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); v3OpenIntel("knowledge"); } });
  }
  // Purely local countdown tick on the stored deadline timestamp — no network requests.
  setInterval(v3TickCountdown, 1000);
}

async function v3Bootstrap() {
  v37WireDirectorDom();
  v35RenderLiveStrip();
  await Promise.all([v3LoadSeason(), v3LoadThoughts(), v35LoadLifeBundle(), v37LoadBusinesses(), v37ProbeDirector()]);
  if (state.activeDrawer === "feed") renderFeedDrawer();
  if (state.activeDrawer === "profile") renderProfileDrawer();
}

function v3ConnectSSE(es) {
  es.addEventListener("inner_thought", (e) => {
    try {
      const d = JSON.parse(e.data);
      if (!d || d.id == null) return;
      state.v3Thoughts = [d, ...state.v3Thoughts.filter((t) => String(t.id) !== String(d.id))].slice(0, 200);
      if (state.activeDrawer === "feed") renderFeedDrawer();
      if (state.activeDrawer === "profile" && state.v3ProfileTab === "mind" && state.selectedId === d.inhabitant_id) {
        const m = state.v3Mind.get(d.inhabitant_id);
        if (m && Array.isArray(m.thoughts)) {
          m.thoughts = [d, ...m.thoughts.filter((t) => String(t.id) !== String(d.id))];
          m.total = (m.total || 0) + 1;
        }
        renderProfileDrawer();
      }
    } catch {}
  });
  for (const ev of ["season_started", "tick_completed"]) {
    es.addEventListener(ev, () => {
      // Push-driven refresh, throttled to at most once per 60s; never a timer loop.
      if (Date.now() - state.v3SeasonLoadedAt > 60000) v3LoadSeason();
    });
  }
  const intelEvents = { social_event: "social", social_event_rsvp: "social", playbook_verified: "playbook", negative_result_logged: "negative", teach_back_verified: "lessons", sealed_review: "reviews", weekly_audit_completed: "audit", personality_shift: "relationships" };
  for (const [ev, key] of Object.entries(intelEvents)) {
    es.addEventListener(ev, () => {
      if (state.activeDrawer === "intel") v3LoadIntel(key);
    });
  }
  const lifeEvents = [
    "curveball_started", "curveball_resolved", "curveball_claimed",
    "competition_started", "competition_entry", "competition_resolved",
    "invite_sent", "invite_accepted", "invite_declined", "invite_responded",
    "leisure_activity", "life_event",
    "rumor_spread", "private_rumor", "dm_leaked", "business_sabotage",
    "public_accusation", "alignment_shifted", "inhabitant_died", "director_goal_changed",
  ];
  const businessEvents = [
    "business_launched", "business_created", "business_updated", "business_pitched",
    "business_sale", "sale_completed", "customer_reaction", "business_review",
    "deal_proposed", "deal_countered", "deal_accepted", "deal_rejected", "deal_walked_away", "b2b_deal",
  ];
  for (const ev of lifeEvents) {
    es.addEventListener(ev, (e) => {
      if (ev === "director_goal_changed") {
        try {
          const d = JSON.parse(e.data);
          if (d?.director) state.v37DirectorSummary = d.director;
        } catch {}
      }
      v35LoadLifeBundle();
    });
  }
  for (const ev of businessEvents) {
    es.addEventListener(ev, () => {
      v37LoadBusinesses();
      v35LoadLifeBundle();
    });
  }
  es.addEventListener("activity", (e) => {
    try {
      const a = JSON.parse(e.data);
      const t = a?.event_type || "";
      if (lifeEvents.includes(t) && Date.now() - state.v35LifeLoadedAt > 5000) {
        v35LoadLifeBundle();
      }
      if (businessEvents.includes(t) && Date.now() - state.v37BusinessesLoadedAt > 5000) {
        v37LoadBusinesses();
      }
    } catch {}
  });
}


/* ==========================================================================
   Transovo World v3.5 — Emergent Life, Fun, Curveballs & Mini-Competitions
   Push-driven via SSE + one-shot load on bootstrap/tab open. ZERO polling.
   ========================================================================== */

function v35FunPct(inh, v) {
  const lifeInh = (state.v35Life?.inhabitants || []).find((x) => x.id === inh.id);
  const raw = v?.fun_pct ?? v?.fun ?? inh?.fun ?? lifeInh?.fun;
  return raw != null ? Math.round(v3Num(raw, 65)) : 65;
}

function v35BurnoutPct(inh, v) {
  const lifeInh = (state.v35Life?.inhabitants || []).find((x) => x.id === inh.id);
  const raw = v?.burnout_pct ?? v?.burnout ?? inh?.burnout ?? lifeInh?.burnout;
  return raw != null ? Math.round(v3Num(raw, 10)) : 10;
}

function v35DeriveMood(inh, v) {
  if (inh?.mood) return { label: v3TitleCase(inh.mood), cls: "v35-mood-upbeat" };
  const fun = v35FunPct(inh, v);
  const burn = v35BurnoutPct(inh, v);
  if (burn >= 75) return { label: "Burnt Out", cls: "v35-mood-burnt" };
  if (burn >= 48) return { label: "Stressed", cls: "v35-mood-stressed" };
  if (fun >= 75 && burn <= 25) return { label: "Thriving", cls: "v35-mood-thriving" };
  if (fun >= 58 && burn <= 35) return { label: "Upbeat", cls: "v35-mood-upbeat" };
  if (fun < 38) return { label: "Restless", cls: "v35-mood-restless" };
  return { label: "Steady", cls: "v35-mood-steady" };
}

function v35MoodBadgeHtml(inh, v) {
  const m = v35DeriveMood(inh, v);
  return `<span class="v35-mood-chip ${m.cls}" title="Live mood derived from fun &amp; burnout">${esc(m.label)}</span>`;
}

function v35ProfileLifestyleHtml(inh) {
  const life = state.v35Life;
  const comp = state.v35Competition || life?.active_competition;
  const invites = (life?.recent_invitations || life?.pending_invitations || []).filter(
    (inv) => inv.from_id === inh.id || inv.to_id === inh.id
  ).slice(0, 3);
  const txs = (life?.recent_transactions || []).filter(
    (tx) => tx.inhabitant_id === inh.id || tx.from_id === inh.id || tx.to_id === inh.id
  ).slice(0, 3);
  const entries = (comp?.entries || []).filter((e) => e.inhabitant_id === inh.id);

  if (!invites.length && !txs.length && !entries.length) return "";

  const rows = [];
  for (const inv of invites) {
    const splitLabel = inv.treating ? `Treating (${v3Num(inv.estimated_cost)} cr)` : `Split (${v3Num(inv.estimated_cost)} cr)`;
    rows.push(`<div class="v35-invite-card">
      <div class="v35-invite-head">
        <span>${actorChipHtml(inv.from_id)} <span class="actor-arrow">→</span> ${actorChipHtml(inv.to_id)}</span>
        <span class="chip">${esc(v3TitleCase(inv.status || "pending"))} · ${esc(splitLabel)}</span>
      </div>
      <p class="v35-invite-act">☕ ${esc(inv.activity || "Hangout invite")}</p>
      ${inv.note ? `<p class="v35-invite-note">${esc(inv.note)}</p>` : ""}
    </div>`);
  }
  for (const ent of entries) {
    rows.push(`<div class="v35-entry-card">
      <div class="v35-entry-head">
        <span style="font-size:11.5px;font-weight:650">🏁 ${esc(comp?.title || "Active Contest")}</span>
        ${ent.score != null ? `<span class="v35-score-pill">Score ${esc(Number(ent.score).toFixed(1))}</span>` : ""}
      </div>
      <p class="v35-entry-pitch">${esc(ent.pitch || "")}</p>
    </div>`);
  }
  for (const tx of txs) {
    rows.push(`<div class="v35-invite-card">
      <div class="v35-invite-head">
        <span style="font-size:11.5px;font-weight:650">✨ ${esc(tx.label || v3TitleCase(tx.kind || "Leisure"))}</span>
        ${tx.cost != null ? `<span class="chip">-${esc(v3Num(tx.cost))} cr</span>` : ""}
      </div>
      ${tx.note ? `<p class="v35-invite-note">${esc(tx.note)}</p>` : ""}
    </div>`);
  }

  return `<section class="card">
    <div class="card-title">
      <span>Lifestyle, Invites &amp; Contests</span>
      <span class="chip chip-accent">Village Life</span>
    </div>
    <div class="item-list">${rows.join("")}</div>
  </section>`;
}

async function v35LoadLifeBundle() {
  if (state.v3IntelLoading.has("life")) return;
  state.v3IntelLoading.add("life");
  const [life, curveballs, competitions] = await Promise.all([
    v3GetJson("/life"),
    v3GetJson("/curveballs"),
    v3GetJson("/competitions"),
  ]);
  state.v3IntelLoading.delete("life");
  state.v35LifeLoadedAt = Date.now();
  if (life && !life.unavailable) {
    state.v35Life = life;
    state.v3Intel.life = life;
    if (life.active_curveball !== undefined) state.v35Curveball = life.active_curveball;
    if (life.active_competition !== undefined) state.v35Competition = life.active_competition;
    if (life.director) state.v37DirectorSummary = life.director;
  }
  if (curveballs && !curveballs.unavailable) {
    state.v3Intel.curveballs = curveballs;
    if (curveballs.active !== undefined) state.v35Curveball = curveballs.active;
  }
  if (competitions && !competitions.unavailable) {
    state.v3Intel.competitions = competitions;
    if (competitions.active !== undefined) state.v35Competition = competitions.active;
  }
  v35RenderLiveStrip();
  if (state.activeDrawer === "intel" && state.v3IntelTab === "life") renderIntelDrawer();
  if (state.activeDrawer === "profile" && state.v3ProfileTab === "overview") renderProfileDrawer();
}

function v35RenderLiveStrip() {
  const strip = document.getElementById("v35-live-strip");
  if (!strip) return;
  const cb = state.v35Curveball;
  const comp = state.v35Competition;
  const dir = state.v37DirectorSummary || state.v35Life?.director || null;
  if (!cb && !comp && !dir) {
    strip.classList.add("hidden");
    strip.innerHTML = "";
    return;
  }
  strip.classList.remove("hidden");
  const pills = [];

  if (dir) {
    const isOpen = dir.goal_mode !== "director";
    const label = isOpen ? "Open World" : (dir.goal_title || "Director Goal");
    const cls = isOpen ? "v37-pill-open" : "v37-pill-goal";
    const icon = isOpen ? "🌍" : "🎬";
    const titleTip = isOpen
      ? "Open World — inhabitants invent their own goals"
      : (dir.goal_prompt || label);
    pills.push(`<button class="v35-strip-pill ${cls}" type="button" data-v37-goal-pill="1" title="${esc(titleTip)}">
      <span class="v35-strip-icon">${icon}</span>
      <span class="v35-strip-text"><strong>${esc(label)}</strong></span>
    </button>`);
  }

  if (cb && cb.status === "active") {
    const pair = Array.isArray(cb.effect?.pair) && cb.effect.pair.length
      ? cb.effect.pair.map((id) => v3Name(id)).join(" & ")
      : "";
    const bonus = cb.effect?.bonus_credits ? `+${v3Num(cb.effect.bonus_credits)} cr` : "";
    pills.push(`<button class="v35-pill v35-pill-twist" type="button" data-v35-open-life="1" title="${esc(cb.description || cb.title || "Active Village Twist")}">
      <span class="v35-pill-badge v35-badge-twist">⚡ Twist</span>
      <span class="v35-pill-title">${esc(cb.title || "Village Curveball")}</span>
      ${pair ? `<span class="v35-pill-meta">${esc(pair)}</span>` : ""}
      ${bonus ? `<span class="v35-pill-meta v35-pill-bonus">${esc(bonus)}</span>` : ""}
      ${cb.expires_at ? `<span id="v35-cb-countdown" class="v35-pill-meta">${esc(v3CountdownText(cb.expires_at))}</span>` : ""}
    </button>`);
  }

  if (comp && comp.status === "active") {
    const entries = Array.isArray(comp.entries) ? [...comp.entries] : [];
    entries.sort((a, b) => v3Num(b.score, -1) - v3Num(a.score, -1));
    const count = comp.entry_count ?? entries.length;
    const leader = entries[0] ? v3Name(entries[0].inhabitant_id) : "";
    const entryMeta = count > 0
      ? `${count} ${count === 1 ? "entry" : "entries"}${leader ? ` · ${leader} leads` : ""}`
      : "Open for entries";
    pills.push(`<button class="v35-pill v35-pill-contest" type="button" data-v35-open-life="1" title="${esc(comp.prompt || comp.title || "Active Mini-Competition")}">
      <span class="v35-pill-badge v35-badge-contest">🏁 Contest</span>
      <span class="v35-pill-title">${esc(comp.title || "Mini-Competition")}</span>
      ${comp.prize_credits ? `<span class="v35-pill-meta v35-pill-bonus">🏆 ${esc(v3Num(comp.prize_credits))} cr</span>` : ""}
      <span class="v35-pill-meta">${esc(entryMeta)}</span>
      ${comp.ends_at ? `<span id="v35-comp-countdown" class="v35-pill-meta">${esc(v3CountdownText(comp.ends_at))}</span>` : ""}
    </button>`);
  }

  if (!pills.length) {
    strip.classList.add("hidden");
    strip.innerHTML = "";
    return;
  }

  strip.innerHTML = pills.join("");
  for (const btn of strip.querySelectorAll("[data-v35-open-life]")) {
    btn.addEventListener("click", () => v3OpenIntel("life"));
  }
  const goalBtn = strip.querySelector("[data-v37-goal-pill]");
  if (goalBtn) {
    goalBtn.addEventListener("click", () => {
      if (state.v37DirectorAuthorized) v37OpenDirectorModal();
      else v3OpenIntel("life");
    });
  }
}

function v35LifeIntelHtml() {
  const life = state.v3Intel.life || state.v35Life;
  const cbData = state.v3Intel.curveballs;
  const compData = state.v3Intel.competitions;
  if (!life && !cbData && !compData) return v3Loading("Loading twists, contests & village life…");

  const cb = cbData?.active || state.v35Curveball || life?.active_curveball;
  const cbHistory = (cbData?.history || []).filter((x) => !cb || x.id !== cb.id);
  const comp = compData?.active || state.v35Competition || life?.active_competition;
  const compHistory = (compData?.history || []).filter((x) => !comp || x.id !== comp.id);
  const invites = life?.recent_invitations || life?.pending_invitations || [];
  const txs = life?.recent_transactions || [];
  const menu = life?.leisure_menu ? Object.values(life.leisure_menu) : [];

  const blocks = [];

  // 1. Active Curveball Card
  if (cb) {
    const pair = Array.isArray(cb.effect?.pair) ? cb.effect.pair : [];
    const bonus = cb.effect?.bonus_credits;
    blocks.push(`<section class="card v35-hero-card">
      <div class="card-title">
        <span>⚡ Active Village Curveball</span>
        <span class="chip chip-accent">${esc(v3TitleCase(cb.kind || "twist"))}</span>
      </div>
      <div style="font-size:14px;font-weight:700;color:var(--text);margin-top:2px">${esc(cb.title || "Village Twist")}</div>
      <p class="v35-hero-desc">${esc(cb.description || "")}</p>
      <div class="v35-meta-row">
        ${pair.length ? pair.map((id) => actorChipHtml(id)).join("") : ""}
        ${bonus ? `<span class="chip chip-green">+${esc(v3Num(bonus))} cr bonus</span>` : ""}
        <span class="chip">${cb.effect?.claimed ? "✓ Claimed" : esc(v3TitleCase(cb.status || "active"))}</span>
        ${cb.expires_at ? `<span class="chip">⏱ <span data-v35-countdown="${esc(cb.expires_at)}">${esc(v3CountdownText(cb.expires_at))}</span></span>` : ""}
      </div>
    </section>`);
  } else {
    blocks.push(`<section class="card"><div class="card-title"><span>⚡ Village Curveballs</span><span class="chip">Calm</span></div><p class="v3-note" style="margin:4px 0 0">No active twist right now — the next surprise curveball will land automatically.</p></section>`);
  }

  // 2. Active Mini-Competition & Leaderboard Card
  if (comp) {
    const entries = Array.isArray(comp.entries) ? [...comp.entries] : [];
    entries.sort((a, b) => v3Num(b.score, -1) - v3Num(a.score, -1));
    blocks.push(`<section class="card v35-hero-card v35-hero-contest">
      <div class="card-title">
        <span>🏁 Active Mini-Competition</span>
        <span class="chip chip-green">🏆 ${esc(v3Num(comp.prize_credits))} cr prize</span>
      </div>
      <div style="font-size:14px;font-weight:700;color:var(--text);margin-top:2px">${esc(comp.title || "Mini-Competition")}</div>
      <p class="v35-hero-desc">${esc(comp.prompt || "")}</p>
      <div class="v35-meta-row" style="margin-bottom:10px">
        <span class="chip chip-accent">${esc(v3TitleCase(comp.kind || "contest"))}</span>
        <span class="chip">${entries.length} ${entries.length === 1 ? "entry" : "entries"}</span>
        ${comp.ends_at ? `<span class="chip">⏱ <span data-v35-countdown="${esc(comp.ends_at)}">${esc(v3CountdownText(comp.ends_at))}</span></span>` : ""}
      </div>
      ${entries.length ? `<div class="item-list">${entries.map((ent, idx) => `<div class="v35-entry-card">
        <div class="v35-entry-head">
          <span style="display:inline-flex;align-items:center;gap:6px">
            <span class="v35-rank-badge ${idx === 0 ? "v35-rank-1" : ""}">#${idx + 1}</span>
            ${actorChipHtml(ent.inhabitant_id)}
          </span>
          ${ent.score != null ? `<span class="v35-score-pill">${esc(Number(ent.score).toFixed(1))} pts</span>` : ""}
        </div>
        <p class="v35-entry-pitch">${esc(ent.pitch || "")}</p>
      </div>`).join("")}</div>` : `<p class="v3-note" style="margin:4px 0 0">No entries submitted yet — inhabitants decide on their own whether to compete.</p>`}
    </section>`);
  }

  // 3. Village Life & Drama: Invitations, Hangouts, Fun Spending
  blocks.push(`<section class="card">
    <div class="card-title">
      <span>☕ Village Life, Invites &amp; Drama</span>
      <span class="chip">${invites.length} ${invites.length === 1 ? "invite" : "invites"}</span>
    </div>
    ${invites.length ? `<div class="item-list">${invites.map((inv) => {
      const splitLabel = inv.treating ? `Treating (${v3Num(inv.estimated_cost)} cr)` : `Split (${v3Num(inv.estimated_cost)} cr)`;
      const stCls = inv.status === "accepted" ? "chip-green" : inv.status === "declined" ? "" : "chip-accent";
      return `<div class="v35-invite-card">
        <div class="v35-invite-head">
          <span>${actorChipHtml(inv.from_id)} <span class="actor-arrow">→</span> ${actorChipHtml(inv.to_id)}</span>
          <span class="chip ${stCls}">${esc(v3TitleCase(inv.status || "pending"))}</span>
        </div>
        <p class="v35-invite-act">${esc(inv.activity || "Hangout")}</p>
        <div class="v35-meta-row" style="margin-top:2px">
          <span class="chip">${esc(v3TitleCase(inv.zone || "village"))}</span>
          <span class="chip">${esc(splitLabel)}</span>
          ${inv.created_at ? `<span class="v3-tl-time">${esc(v3FmtDayTime(inv.created_at))}</span>` : ""}
        </div>
        ${inv.note ? `<p class="v35-invite-note">“${esc(inv.note)}”</p>` : ""}
        ${inv.response_reason ? `<p class="v35-invite-note"><strong>Response:</strong> ${esc(inv.response_reason)}</p>` : ""}
      </div>`;
    }).join("")}</div>` : `<p class="v3-note" style="margin:4px 0 0">No invitations sent yet — inhabitants freely invite each other out for coffee, gifts, and hangouts.</p>`}
    ${txs.length ? `<div style="margin-top:12px"><div class="v3-kicker" style="margin-bottom:6px">Recent Fun Spending &amp; Gifts</div><div class="item-list">${txs.slice(0, 8).map((tx) => `<div class="list-item"><div class="list-item-head">${actorChipHtml(tx.inhabitant_id || tx.from_id)}<span class="chip">-${esc(v3Num(tx.cost || tx.amount))} cr</span></div><p>${esc(tx.label || tx.reason || v3TitleCase(tx.kind || "leisure"))}</p></div>`).join("")}</div></div>` : ""}
  </section>`);

  // 3b. Village Drama (Rumors, DM Leaks, Sabotage, Call-Outs)
  blocks.push(v37DramaSectionHtml(life));

  // 4. Past Twists & Contest Winners (when history exists)
  if (cbHistory.length || compHistory.length) {
    blocks.push(`<section class="card">
      <div class="card-title"><span>Recent Twist &amp; Contest History</span></div>
      <div class="item-list">
        ${cbHistory.slice(0, 4).map((h) => `<div class="list-item"><div class="list-item-head"><span>⚡ ${esc(h.title || "Twist")}</span><span class="chip">${esc(v3TitleCase(h.status || "resolved"))}</span></div>${h.resolution_note ? `<p>${esc(h.resolution_note)}</p>` : ""}</div>`).join("")}
        ${compHistory.slice(0, 4).map((h) => `<div class="list-item"><div class="list-item-head"><span>🏁 ${esc(h.title || "Contest")}</span>${h.winner_id ? actorChipHtml(h.winner_id) : `<span class="chip">${esc(v3TitleCase(h.status || "resolved"))}</span>`}</div>${h.winner_note ? `<p>${esc(h.winner_note)}</p>` : ""}</div>`).join("")}
      </div>
    </section>`);
  }

  // 5. Village Leisure Menu
  if (menu.length) {
    blocks.push(`<section class="card">
      <div class="card-title"><span>Village Leisure Menu</span><span class="chip">Optional Spending</span></div>
      <p class="v3-note" style="margin:2px 0 4px">Inhabitants choose on their own when to unwind, treat a friend, or host a hangout.</p>
      <div class="v35-leisure-grid">
        ${menu.map((m) => `<div class="v35-leisure-item">
          <div class="v35-leisure-label">${esc(m.label || v3TitleCase(m.key))}</div>
          <div class="v35-leisure-meta">${esc(v3Num(m.base_cost))} cr${m.split_cost ? ` (${esc(v3Num(m.split_cost))} cr split)` : ""} · +${esc(v3Num(m.fun_delta))} fun · ${esc(v3Num(m.burnout_delta))} burnout</div>
        </div>`).join("")}
      </div>
    </section>`);
  }

  return blocks.join("");
}


/* ==========================================================================
   Transovo World v3.6–v3.7 — Life Force, Businesses & B2B Deals, Ambitions,
   Light/Shadow Balance, Village Drama & Admin-Only Director Controls
   ========================================================================== */

function v37LifeInh(id) {
  return (state.v35Life?.inhabitants_life || []).find((x) => x.id === id) || null;
}

function v37AlignInh(id) {
  return (state.v35Life?.inhabitants_alignment || []).find((x) => x.id === id) || null;
}

function v37LifeForce(inh) {
  const lifeRow = v37LifeInh(inh?.id);
  const raw = inh?.life_force ?? lifeRow?.life_force;
  return raw != null ? Math.round(v3Clamp(raw)) : 85;
}

function v37ProfileAlertsHtml(inh) {
  const lifeRow = v37LifeInh(inh.id);
  const alive = inh.alive ?? lifeRow?.alive ?? 1;
  const lf = v37LifeForce(inh);
  const warn = inh.survival_warning || lifeRow?.survival_warning || "";
  if (alive === 0) {
    const cause = inh.cause_of_death || lifeRow?.cause_of_death || "Life Force reached 0";
    const when = inh.deceased_at || lifeRow?.deceased_at || "";
    return `<section class="v37-deceased-banner">
      <strong>🪦 In Memoriam — ${esc(inh.name)} (Deceased)</strong>
      <div style="margin-top:3px">Cause: ${esc(cause)}${when ? ` · ${esc(v3FmtDayTime(when))}` : ""}</div>
    </section>`;
  }
  if (warn || lf < 45) {
    return `<section class="v37-survival-warn">
      ⚠️ Survival Warning: ${esc(warn || `Life Force is critically low (${lf}/100) — needs food, rest, or credits.`)}
    </section>`;
  }
  return "";
}

function v37ProfileFinanceAndLifeForceHtml(inh) {
  const lifeRow = v37LifeInh(inh.id);
  const lf = v37LifeForce(inh);
  const lfCls = lf >= 70 ? "fill-lf-good" : lf >= 45 ? "fill-lf-warn" : "fill-lf-crit";
  const lfLabel = inh.alive === 0 ? "Deceased" : (lf >= 70 ? "Healthy" : lf >= 45 ? "Strained" : "Critical");
  const finStatus = (inh.financial_status || lifeRow?.financial_status || "stable").toLowerCase();
  const rent = inh.daily_upkeep_credits ?? state.v35Life?.daily_upkeep_credits ?? 15;
  const cr = getCreditsFor(inh.id);

  return `
    <div class="v37-fin-strip">
      <span class="chip chip-green">💰 ${cr} cr</span>
      <span class="chip chip-fin-${esc(finStatus)}">${esc(v3TitleCase(finStatus))}</span>
      <span class="chip">🏠 Rent: ${esc(rent)} cr/day</span>
    </div>
    <div class="vital-row">
      <div class="vital-head"><span>♥ Life Force (${esc(lfLabel)})</span><span>${lf} / 100</span></div>
      <div class="vital-bar"><div class="vital-fill ${lfCls}" style="width:${lf}%"></div></div>
    </div>
  `;
}

function v37ProfileAmbitionAndAlignmentHtml(inh) {
  const lifeRow = v37LifeInh(inh.id);
  const alignRow = v37AlignInh(inh.id);
  const ambObj = state.v35Life?.personal_ambitions?.[inh.id];
  const ambition = inh.personal_ambition || lifeRow?.personal_ambition || ambObj?.ambition || "";

  const lightPct = Math.round(v3Clamp(inh.light_pct ?? alignRow?.light_pct ?? 55));
  const shadowPct = Math.round(v3Clamp(inh.shadow_pct ?? alignRow?.shadow_pct ?? (100 - lightPct)));
  const traits = inh.shadow_traits || alignRow?.shadow_traits || "";
  const shifts = Array.isArray(alignRow?.recent_shifts)
    ? alignRow.recent_shifts
    : (state.v35Life?.alignment_shifts || []).filter((s) => s.inhabitant_id === inh.id);

  const ambitionCard = ambition
    ? `<section class="card">
        <div class="card-title">
          <span>🎯 Personal Ambition</span>
          <span class="chip chip-accent">Self-Authored</span>
        </div>
        <p class="v37-ambition-text">“${esc(ambition)}”</p>
      </section>`
    : "";

  const shiftsHtml = shifts.length
    ? `<details class="v37-shifts-details">
        <summary><span>Alignment Shifts (${shifts.length})</span><span>▾</span></summary>
        <div class="v37-shifts-list">
          ${shifts.slice(0, 8).map((s) => {
            const deltaShadow = v3Num(s.delta_shadow, 0);
            const warmer = deltaShadow < 0;
            const badge = warmer ? `+${Math.abs(deltaShadow)}% Light` : `+${Math.abs(deltaShadow)}% Shadow`;
            return `<div class="v37-shift-row">
              <div class="v37-shift-head">
                <span class="${warmer ? "v37-shift-warmer" : "v37-shift-darker"}">${warmer ? "☀️" : "🌒"} ${esc(badge)} (${esc(s.light_before)}→${esc(s.light_after)}% light)</span>
                <span class="v3-tl-time">${esc(v3FmtDayTime(s.created_at))}</span>
              </div>
              <div>${esc(s.reason || v3TitleCase(s.source || "shift"))}</div>
            </div>`;
          }).join("")}
        </div>
      </details>`
    : `<div class="v3-note" style="margin-top:8px">No alignment shifts recorded yet — balance drifts organically from lived experiences.</div>`;

  const alignCard = `<section class="card">
    <div class="card-title">
      <span>⚖️ Light / Shadow Balance</span>
      <span class="chip">${lightPct}% / ${shadowPct}%</span>
    </div>
    <div class="v37-align-labels">
      <span class="v37-align-light-lbl">☀️ Light ${lightPct}%</span>
      <span class="v37-align-shadow-lbl">Shadow ${shadowPct}% 🌒</span>
    </div>
    <div class="v37-align-bar" role="img" aria-label="Light ${lightPct} percent, Shadow ${shadowPct} percent">
      <div class="v37-align-light" style="width:${lightPct}%"></div>
      <div class="v37-align-shadow" style="width:${shadowPct}%"></div>
    </div>
    ${traits ? `<p class="v37-shadow-traits"><strong>Shadow tendencies:</strong> ${esc(traits)}</p>` : ""}
    ${shiftsHtml}
  </section>`;

  return ambitionCard + alignCard;
}

async function v37LoadBusinesses() {
  if (state.v3IntelLoading.has("businesses")) return;
  state.v3IntelLoading.add("businesses");
  const data = await v3GetJson("/businesses");
  state.v3IntelLoading.delete("businesses");
  state.v37BusinessesLoadedAt = Date.now();
  if (data && !data.unavailable) {
    state.v37Businesses = data;
    state.v3Intel.businesses = data;
  }
  if (state.activeDrawer === "intel" && state.v3IntelTab === "businesses") renderIntelDrawer();
}

function v37BusinessesHtml() {
  const data = state.v3Intel.businesses || state.v37Businesses || state.v35Life;
  if (!data) return v3Loading("Loading businesses, B2B deals & wealth leaderboard…");

  const upkeep = data.daily_upkeep_credits ?? state.v35Life?.daily_upkeep_credits ?? 15;
  const wealth = Array.isArray(data.wealth_leaderboard) ? data.wealth_leaderboard : [];
  const businesses = Array.isArray(data.businesses) ? data.businesses : [];
  const activeDeals = Array.isArray(data.active_deals) ? data.active_deals : (Array.isArray(data.deals) ? data.deals : []);
  const sales = Array.isArray(data.recent_sales) ? data.recent_sales : [];
  const reactions = Array.isArray(data.customer_reactions) ? data.customer_reactions : [];

  const blocks = [];

  blocks.push(`<section class="card">
    <div class="card-title">
      <span>🏆 Wealth Leaderboard</span>
      <span class="chip">🏠 ${esc(upkeep)} cr/day upkeep</span>
    </div>
    ${wealth.length ? `<div class="v37-wealth-list">${wealth.map((w, idx) => {
      const fin = (w.financial_status || "stable").toLowerCase();
      return `<div class="v37-wealth-row">
        <div class="v37-wealth-left">
          <span class="v37-rank">#${esc(w.rank || idx + 1)}</span>
          ${actorChipHtml(w.id, w.name)}
          ${w.mbti ? `<span class="chip">${esc(w.mbti)}</span>` : ""}
        </div>
        <div class="v37-wealth-right">
          <span class="chip chip-fin-${esc(fin)}">${esc(v3TitleCase(fin))}</span>
          <span class="chip chip-green">${esc(v3Num(w.credits))} cr</span>
        </div>
      </div>`;
    }).join("")}</div>` : `<p class="v3-note" style="margin:4px 0 0">Leaderboard populates as inhabitants earn and spend credits.</p>`}
  </section>`);

  blocks.push(`<section class="card">
    <div class="card-title">
      <span>🏪 Village Businesses</span>
      <span class="chip chip-accent">${businesses.length} active</span>
    </div>
    ${businesses.length ? `<div class="item-list">${businesses.map((b) => {
      const price = b.price_credits ?? b.price ?? 0;
      const salesCount = b.sales_count ?? b.total_sales ?? 0;
      const rev = b.total_revenue ?? b.revenue_credits ?? 0;
      return `<div class="v37-biz-card">
        <div class="v37-biz-head">
          <div>
            <div class="v37-biz-name">${esc(b.name || "Village Venture")}</div>
            <div style="margin-top:4px">${actorChipHtml(b.owner_id)}</div>
          </div>
          <span class="chip chip-green">${esc(v3Num(price))} cr</span>
        </div>
        ${b.pitch || b.description ? `<p class="v37-biz-pitch">${esc(b.pitch || b.description)}</p>` : ""}
        <div class="v37-biz-meta">
          <span class="chip">📦 ${esc(v3Num(salesCount))} sales</span>
          <span class="chip">💵 ${esc(v3Num(rev))} cr rev</span>
          ${b.category ? `<span class="chip">${esc(v3TitleCase(b.category))}</span>` : ""}
        </div>
      </div>`;
    }).join("")}</div>` : `<p class="v3-note" style="margin:4px 0 0">No businesses launched yet — inhabitants can start ventures anytime.</p>`}
  </section>`);

  blocks.push(`<section class="card">
    <div class="card-title">
      <span>🤝 B2B Deals &amp; Negotiations</span>
      <span class="chip">${activeDeals.length}</span>
    </div>
    ${activeDeals.length ? `<div class="item-list">${activeDeals.slice(0, 12).map((d) => {
      const offer = d.current_offer_credits ?? d.offer_credits ?? d.price_credits ?? 0;
      const counters = Array.isArray(d.counter_history) ? d.counter_history.length : (d.rounds || 0);
      return `<div class="list-item">
        <div class="list-item-head">
          <span>${actorChipHtml(d.proposer_id || d.from_id)} → ${actorChipHtml(d.target_id || d.to_id)}</span>
          <span class="chip chip-accent">${esc(v3TitleCase(d.status || "open"))}</span>
        </div>
        <p>${esc(d.scope || d.description || d.title || "B2B service negotiation")}</p>
        <div class="v37-biz-meta">
          <span class="chip chip-green">${esc(v3Num(offer))} cr</span>
          ${counters ? `<span class="chip">${esc(counters)} counter(s)</span>` : ""}
        </div>
      </div>`;
    }).join("")}</div>` : `<p class="v3-note" style="margin:4px 0 0">No B2B negotiations on the table yet — inhabitants can propose, counter, accept, or walk away.</p>`}
  </section>`);

  const reviewItems = reactions.length ? reactions : sales;
  blocks.push(`<section class="card">
    <div class="card-title">
      <span>💸 Recent Sales &amp; Customer Reviews</span>
      <span class="chip">${reviewItems.length}</span>
    </div>
    ${reviewItems.length ? `<div class="item-list">${reviewItems.slice(0, 12).map((r) => {
      const sentiment = (r.sentiment || r.reaction || "satisfied").toLowerCase();
      return `<div class="list-item">
        <div class="list-item-head">
          <span>${actorChipHtml(r.buyer_id || r.customer_id)} → ${esc(r.business_name || v3Name(r.seller_id || r.owner_id))}</span>
          <span class="chip chip-rev-${esc(sentiment)}">${esc(v3TitleCase(sentiment))}</span>
        </div>
        ${r.comment || r.review || r.note ? `<p>“${esc(r.comment || r.review || r.note)}”</p>` : ""}
        ${r.amount_credits || r.price_credits ? `<div class="v37-biz-meta"><span class="chip">${esc(v3Num(r.amount_credits || r.price_credits))} cr</span></div>` : ""}
      </div>`;
    }).join("")}</div>` : `<p class="v3-note" style="margin:4px 0 0">No completed sales or customer reviews yet.</p>`}
  </section>`);

  return blocks.join("");
}

function v37DramaSectionHtml(life) {
  const drama = Array.isArray(life?.recent_drama) ? life.recent_drama : [];
  const kindMeta = {
    rumor: { icon: "🤫", label: "Rumor" },
    private_rumor: { icon: "🤫", label: "Rumor" },
    leak: { icon: "🧨", label: "DM Leak" },
    dm_leak: { icon: "🧨", label: "DM Leak" },
    sabotage: { icon: "🗡️", label: "Sabotage" },
    callout: { icon: "⚖️", label: "Public Call-Out" },
    public_accusation: { icon: "⚖️", label: "Public Call-Out" },
  };
  return `<section class="card">
    <div class="card-title">
      <span>🎭 Village Drama &amp; Whispers</span>
      <span class="chip">${drama.length}</span>
    </div>
    ${drama.length ? `<div class="item-list">${drama.slice(0, 12).map((d) => {
      const km = kindMeta[(d.kind || d.type || "").toLowerCase()] || { icon: "🎭", label: v3TitleCase(d.kind || "drama") };
      const isPrivate = d.is_private || d.visibility === "private" || (d.kind || "").includes("rumor");
      return `<div class="list-item">
        <div class="list-item-head">
          <span>${km.icon} ${actorChipHtml(d.actor_id || d.from_id)}${d.target_id ? ` → ${actorChipHtml(d.target_id)}` : ""}</span>
          <span class="v35-rel-badges">
            ${isPrivate ? '<span class="v37-spectator-badge">👁 Spectator Only</span>' : ""}
            <span class="chip">${esc(km.label)}</span>
          </span>
        </div>
        ${d.content || d.summary ? `<p>${esc(d.content || d.summary)}</p>` : ""}
        ${d.created_at ? `<div class="v3-tl-time">${esc(v3FmtDayTime(d.created_at))}</div>` : ""}
      </div>`;
    }).join("")}</div>` : `<p class="v3-note" style="margin:4px 0 0">Quiet so far — rumors, DM leaks, sabotage trails, and public call-outs will surface here.</p>`}
  </section>`;
}

/* ---------------- Admin-Only Director Controls (v3.7) ---------------- */

function v37WireDirectorDom() {
  const btn = document.getElementById("v37-director-btn");
  const modal = document.getElementById("v37-director-modal");
  const closeBtn = document.getElementById("v37-director-close");
  if (btn) btn.addEventListener("click", () => v37OpenDirectorModal());
  if (closeBtn) closeBtn.addEventListener("click", () => v37CloseDirectorModal());
  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) v37CloseDirectorModal();
    });
  }
}

async function v37ProbeDirector() {
  try {
    const res = await fetch(`${API_BASE}/director?probe=1`, { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.authorized) {
      state.v37DirectorAuthorized = true;
      state.v37DirectorData = data;
      if (data.director) state.v37DirectorSummary = data.director;
      const btn = document.getElementById("v37-director-btn");
      if (btn) btn.classList.remove("hidden");
      v35RenderLiveStrip();
    }
  } catch {
    // Public spectator — stay silent with 0 console errors.
  }
}

async function v37OpenDirectorModal() {
  const modal = document.getElementById("v37-director-modal");
  if (!modal) return;
  modal.classList.remove("hidden");
  v37RenderDirectorModal("Loading Director state…");
  try {
    const res = await fetch(`${API_BASE}/director?probe=1`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      if (data?.authorized) {
        state.v37DirectorData = data;
        if (!state.v37DirectorSelectedInh && Array.isArray(data.inhabitants) && data.inhabitants.length) {
          state.v37DirectorSelectedInh = data.inhabitants[0].id;
        }
        v37RenderDirectorModal();
        return;
      }
    }
    v37RenderDirectorModal("Admin session required.");
  } catch {
    v37RenderDirectorModal("Could not reach World Director.");
  }
}

function v37CloseDirectorModal() {
  const modal = document.getElementById("v37-director-modal");
  if (modal) modal.classList.add("hidden");
}

function v37RenderDirectorModal(loadingText) {
  const body = document.getElementById("v37-director-body");
  if (!body) return;
  if (loadingText) {
    body.innerHTML = `<div class="v3-note">${esc(loadingText)}</div>`;
    return;
  }
  const d = state.v37DirectorData || {};
  const dir = d.director || { goal_mode: "open", director_goal_title: "", director_goal_prompt: "" };
  const presets = Array.isArray(d.presets) ? d.presets : [];
  const inhs = Array.isArray(d.inhabitants) ? d.inhabitants : [];
  const selId = state.v37DirectorSelectedInh || inhs[0]?.id || "";
  const sel = inhs.find((x) => x.id === selId) || inhs[0] || null;
  const lightVal = Math.max(15, Math.min(85, Math.round(v3Num(sel?.light_pct, 55))));

  body.innerHTML = `
    <section class="v37-dir-section">
      <div class="card-title"><span>1. Village Goal Mode</span><span class="chip chip-accent">${dir.goal_mode === "director" ? "Director Goal" : "Open World"}</span></div>
      <div class="v37-dir-presets">
        ${presets.map((p) => `<button class="v37-preset-btn ${(p.goal_mode === "open" && dir.goal_mode === "open") || (p.goal_mode === "director" && dir.goal_mode === "director" && p.title === dir.director_goal_title) ? "active" : ""}" data-dir-preset="${esc(p.id)}" type="button">${esc(p.title)}</button>`).join("")}
      </div>
      <div>
        <label class="v37-field-label" for="v37-dir-mode">Mode</label>
        <select id="v37-dir-mode" class="v37-select">
          <option value="open" ${dir.goal_mode === "open" ? "selected" : ""}>Open World (inhabitants invent their own goals)</option>
          <option value="director" ${dir.goal_mode === "director" ? "selected" : ""}>Director Goal (custom scenario/goal)</option>
        </select>
      </div>
      <div>
        <label class="v37-field-label" for="v37-dir-title">Goal Title (when Director Goal)</label>
        <input id="v37-dir-title" class="v37-input" type="text" maxlength="160" value="${esc(dir.director_goal_title || "")}" placeholder="e.g. Business &amp; Survival Race" />
      </div>
      <div>
        <label class="v37-field-label" for="v37-dir-prompt">Goal Prompt</label>
        <textarea id="v37-dir-prompt" class="v37-textarea" maxlength="2000" placeholder="Describe the village scenario…">${esc(dir.director_goal_prompt || "")}</textarea>
      </div>
      <div style="display:flex;align-items:center;gap:10px">
        <button id="v37-dir-save-goal" class="v37-primary-btn" type="button">Save Goal Mode</button>
        <span id="v37-dir-goal-status" class="v37-dir-status"></span>
      </div>
    </section>

    ${sel ? `<section class="v37-dir-section">
      <div class="card-title"><span>2. Inhabitant Alignment &amp; Secret Agenda</span><span class="chip">${inhs.length} inhabitants</span></div>
      <div>
        <label class="v37-field-label" for="v37-dir-inh">Select Inhabitant</label>
        <select id="v37-dir-inh" class="v37-select">
          ${inhs.map((x) => `<option value="${esc(x.id)}" ${x.id === sel.id ? "selected" : ""}>${esc(x.name || x.id)} (${esc(x.mbti || "")}) — ${esc(x.light_pct ?? 55)}% Light / ${esc(x.shadow_pct ?? 45)}% Shadow</option>`).join("")}
        </select>
      </div>
      <div>
        <div class="v37-align-labels">
          <span class="v37-align-light-lbl">☀️ Light: <span id="v37-dir-light-lbl">${lightVal}%</span></span>
          <span class="v37-align-shadow-lbl">Shadow: <span id="v37-dir-shadow-lbl">${100 - lightVal}%</span> 🌒</span>
        </div>
        <input id="v37-dir-slider" type="range" min="15" max="85" value="${lightVal}" style="width:100%" />
      </div>
      <div>
        <label class="v37-field-label" for="v37-dir-traits">Shadow Traits</label>
        <input id="v37-dir-traits" class="v37-input" type="text" maxlength="300" value="${esc(sel.shadow_traits || "")}" />
      </div>
      <div>
        <label class="v37-field-label" for="v37-dir-agenda">Private Secret Agenda (Private — only this inhabitant sees this)</label>
        <textarea id="v37-dir-agenda" class="v37-textarea" maxlength="600" placeholder="Leave blank for no secret agenda…">${esc(sel.secret_agenda || "")}</textarea>
      </div>
      <div style="display:flex;align-items:center;gap:10px">
        <button id="v37-dir-save-profile" class="v37-primary-btn" type="button">Save Inhabitant</button>
        <span id="v37-dir-prof-status" class="v37-dir-status"></span>
      </div>
    </section>` : ""}
  `;

  for (const pb of body.querySelectorAll("[data-dir-preset]")) {
    pb.addEventListener("click", () => {
      const p = presets.find((x) => x.id === pb.dataset.dirPreset);
      if (!p) return;
      const modeEl = body.querySelector("#v37-dir-mode");
      const titleEl = body.querySelector("#v37-dir-title");
      const promptEl = body.querySelector("#v37-dir-prompt");
      if (modeEl) modeEl.value = p.goal_mode;
      if (titleEl && p.goal_mode === "director") titleEl.value = p.title || "";
      if (promptEl && p.goal_mode === "director") promptEl.value = p.prompt || "";
      for (const b2 of body.querySelectorAll("[data-dir-preset]")) b2.classList.toggle("active", b2 === pb);
    });
  }

  const saveGoalBtn = body.querySelector("#v37-dir-save-goal");
  if (saveGoalBtn) {
    saveGoalBtn.addEventListener("click", async () => {
      const stEl = body.querySelector("#v37-dir-goal-status");
      saveGoalBtn.disabled = true;
      if (stEl) { stEl.textContent = "Saving…"; stEl.classList.remove("err"); }
      try {
        const mode = body.querySelector("#v37-dir-mode")?.value || "open";
        const title = body.querySelector("#v37-dir-title")?.value || "";
        const prompt = body.querySelector("#v37-dir-prompt")?.value || "";
        const res = await fetch(`${API_BASE}/director/goal`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ goal_mode: mode, director_goal_title: title, director_goal_prompt: prompt }),
        });
        const out = await res.json();
        if (!res.ok || !out.ok) throw new Error(out.error || "Save failed");
        if (out.director) {
          state.v37DirectorData.director = out.director;
          state.v37DirectorSummary = {
            goal_mode: out.director.goal_mode,
            goal_title: out.director.goal_mode === "director" ? out.director.director_goal_title : "Open World",
            goal_prompt: out.director.goal_mode === "director" ? out.director.director_goal_prompt : "",
          };
          v35RenderLiveStrip();
        }
        if (stEl) stEl.textContent = "✓ Saved";
      } catch (err) {
        if (stEl) { stEl.textContent = err.message || "Error"; stEl.classList.add("err"); }
      } finally {
        saveGoalBtn.disabled = false;
      }
    });
  }

  const inhSel = body.querySelector("#v37-dir-inh");
  if (inhSel) {
    inhSel.addEventListener("change", () => {
      state.v37DirectorSelectedInh = inhSel.value;
      v37RenderDirectorModal();
    });
  }

  const slider = body.querySelector("#v37-dir-slider");
  if (slider) {
    slider.addEventListener("input", () => {
      const lv = Number(slider.value);
      const ll = body.querySelector("#v37-dir-light-lbl");
      const sl = body.querySelector("#v37-dir-shadow-lbl");
      if (ll) ll.textContent = lv + "%";
      if (sl) sl.textContent = (100 - lv) + "%";
    });
  }

  const saveProfBtn = body.querySelector("#v37-dir-save-profile");
  if (saveProfBtn && sel) {
    saveProfBtn.addEventListener("click", async () => {
      const stEl = body.querySelector("#v37-dir-prof-status");
      saveProfBtn.disabled = true;
      if (stEl) { stEl.textContent = "Saving…"; stEl.classList.remove("err"); }
      try {
        const light_pct = Number(body.querySelector("#v37-dir-slider")?.value || 55);
        const shadow_traits = body.querySelector("#v37-dir-traits")?.value || "";
        const secret_agenda = body.querySelector("#v37-dir-agenda")?.value || "";
        const res = await fetch(`${API_BASE}/director/profile`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ inhabitant_id: sel.id, light_pct, shadow_traits, secret_agenda }),
        });
        const out = await res.json();
        if (!res.ok || !out.ok) throw new Error(out.error || "Save failed");
        sel.light_pct = light_pct;
        sel.shadow_pct = 100 - light_pct;
        sel.shadow_traits = shadow_traits;
        sel.secret_agenda = secret_agenda;
        const liveInh = state.inhabitants.find((x) => x.id === sel.id);
        if (liveInh) {
          liveInh.light_pct = light_pct;
          liveInh.shadow_pct = 100 - light_pct;
          liveInh.shadow_traits = shadow_traits;
        }
        if (state.activeDrawer === "profile" && state.selectedId === sel.id) renderProfileDrawer();
        if (stEl) stEl.textContent = "✓ Saved";
      } catch (err) {
        if (stEl) { stEl.textContent = err.message || "Error"; stEl.classList.add("err"); }
      } finally {
        saveProfBtn.disabled = false;
      }
    });
  }
}
