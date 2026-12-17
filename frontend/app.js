// Rendering, interaction and HTTP only. All simulation state is owned by C.
import { createCity } from "/city.js";
import { createGooeyNav } from "/gooey-nav.js";
import { createCounter, createHoldButton, createStatusMark } from "/bits.js";
const $ = (s, root = document) => root.querySelector(s);
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const num = (n, digits = 1) =>
  Number(n).toLocaleString("en-US", { maximumFractionDigits: digits });
// /app#benchmark etc. open a page directly (used by the landing page links)
const HASH_PAGES = { vulnerability: "Vulnerability Report", benchmark: "Benchmark", setup: "Grid Setup", comparison: "Comparison", states: "System states" };
const ui = {
  page: HASH_PAGES[location.hash.slice(1)] || "Simulator",
  names: false,
  inspector: null,
  vulnerable: false,
  from: null,
  to: null,
  percent: 20,
  busy: false,
  benchmark: null,
  benchBusy: false,
  vulnerability: null,
  vulnerabilityError: null,
  contingency: null,
  contingencyBusy: false,
  faultEdge: false,
  modal: null,
  nodesFile: null,
  edgesFile: null,
  menu: null,
  drawer: null,
};
let state = null,
  connected = false,
  toastTimer,
  polling = false,
  detailVersion = 0;

const paths = {
  bolt: "M13 2 4 13h7l-1 9 10-13h-7l1-7Z",
  play: "m8 5 11 7-11 7V5Z",
  pause: "M8 5v14M16 5v14",
  step: "m5 5 10 7-10 7V5ZM19 5v14",
  reset: "M4 9a8 8 0 1 1 0 6M4 3v6h6",
  fault: "m7 3-5 9 5 9h10l5-9-5-9H7Zm2 5 6 8m0-8-6 8",
  line: "m3 3 7 7m4 4 7 7M3 21l7-7m4-4 7-7",
  spike: "M2 13h5l3-9 4 16 3-7h5",
  repair: "m14 4-4 4 4 4 4-4a7 7 0 0 1-8 9l-5 5-3-3 5-5a7 7 0 0 1 7-10Z",
  down: "m6 9 6 6 6-6",
  close: "m6 6 12 12M6 18 18 6",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6",
  warning: "m12 3 10 18H2L12 3Zm0 6v5m0 3v1",
  inspect: "M4 4h16v16H4zM9 4v16M9 10h11",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  check: "m5 12 4 4L19 6",
  eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  eyeOff: "M3 3l18 18M10.6 5.1Q11.3 5 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7c1.8 0 3.4-.5 4.8-1.3M9.9 9.9a3 3 0 0 0 4.2 4.2",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16ZM10 20.5a2 2 0 0 0 4 0",
  arrowUp: "M7 17 17 7M9 7h8v8",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  target: "M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 11a1 1 0 1 0 1 1M15 9l5-5M17 4h3v3",
  shield: "M12 3 5 6v6c0 4 3 7.5 7 9 4-1.5 7-5 7-9V6l-7-3Z",
  spin: "M20 12a8 8 0 1 1-3-6.2M20 4v4h-4",
};
const C = {
  text: "#ececec",
  dead: "#3d3d3d",
  steel: "#7ba7da",
  green: "#3dbe6c",
  amber: "#e8a33a",
  red: "#f0524d",
};
// Mark: a busbar feeding three loads; the middle breaker is open, its load shed.
function logo() {
  return `<svg viewBox="0 0 40 40" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="square"><path d="M5 8h30" stroke-width="3.5"/><path d="M10 8v18M30 8v18M20 8v8M20 16l6 7M20 25v1" stroke-width="2.5"/><circle cx="10" cy="31" r="4" fill="currentColor" stroke="none"/><circle cx="30" cy="31" r="4" fill="currentColor" stroke="none"/><circle cx="20" cy="31" r="3.2" stroke-width="1.8"/></svg>`;
}
const datasetNames = {
  demo: "teaching grid",
  ieee14: "IEEE 14-bus grid",
  random100: "random 100-node grid",
  random1000: "random 1,000-node grid",
  random5000: "random 5,000-node grid",
};
const datasetName = () => datasetNames[state.dataset] || state.dataset;
function icon(name, cls = "") {
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name] || paths.inspect}"/></svg>`;
}
function chip(text, type = "") {
  return `<span class="chip ${type}"><i class="dot"></i>${esc(text)}</span>`;
}
function statusLabel(n) {
  return n.status === "RESTORED"
    ? "Restored"
    : n.status === "LIMITED"
      ? `Limited (${num(n.suppliedMW)} of ${num(n.demandMW)} MW)`
      : "Temporarily disconnected";
}
function notify(message, error = false) {
  const t = $("#toast");
  t.textContent = message;
  t.className = `show${error ? " error" : ""}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = ""), 5500);
}

async function api(path, body) {
  const response = await fetch(
    `/api/${path}`,
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}
async function mutate(path, body = {}) {
  if (ui.busy) return;
  ui.busy = true;
  renderHeader();
  try {
    const next = await api(path, body);
    const gridChanged = !state || next.revision !== state.revision;
    state = next;
    recordHistory();
    connected = true;
    if (gridChanged) {
      ui.vulnerability = null;
      ui.contingency = null;
      detailVersion++;
    }
    closeModal();
    render();
    if (ui.inspector) await loadInspector();
    if (gridChanged && (ui.page === "Vulnerability Report" || ui.vulnerable))
      await loadVulnerabilities();
  } catch (error) {
    notify(error.message, true);
  } finally {
    ui.busy = false;
    renderHeader();
  }
}
const PAGES = [
  ["Simulator", "Overview"],
  ["Vulnerability Report", "Vulnerability"],
  ["Benchmark", "Benchmark"],
  ["Grid Setup", "Grid setup"],
  ["Comparison", "Comparison"],
  ["System states", "System states"],
];
let gooey = null;
// Patch the live DOM to match new HTML instead of replacing it, so unchanged
// elements (glass chips, pills, charts) are never re-created and never flash.
function morph(target, html) {
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  patchChildren(target, tpl.content);
}
const nodeKey = (n) =>
  n.nodeType !== 1 ? "" : n.dataset.counter != null ? `c:${n.dataset.counter}` : n.dataset.liveCounter != null ? `c:${n.dataset.liveCounter}` : n.id ? `#${n.id}` : "";
function patchChildren(from, to) {
  const before = [...from.childNodes],
    after = [...to.childNodes];
  after.forEach((next, i) => {
    const cur = before[i];
    if (!cur) from.appendChild(next);
    else if (cur.nodeType !== next.nodeType || cur.nodeName !== next.nodeName || nodeKey(cur) !== nodeKey(next)) from.replaceChild(next, cur);
    else if (cur.nodeType !== 1) {
      if (cur.nodeValue !== next.nodeValue) cur.nodeValue = next.nodeValue;
    } else if (cur.dataset.liveCounter != null) counters.get(cur.dataset.liveCounter)?.set(Number(next.dataset.value));
    else patchElement(cur, next);
  });
  for (let i = after.length; i < before.length; i++) before[i].remove();
}
function patchElement(el, next) {
  for (const { name } of [...el.attributes]) if (!next.hasAttribute(name)) el.removeAttribute(name);
  for (const { name, value } of [...next.attributes]) if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  // a status mark's child is its persistent glyph; mountLive keeps it in place
  if (el.dataset.mark == null) patchChildren(el, next);
  const tag = el.tagName;
  if (el === document.activeElement || el.type === "file") return;
  if (tag === "INPUT") {
    if (el.type === "checkbox" || el.type === "radio") el.checked = next.hasAttribute("checked");
    else el.value = next.getAttribute("value") ?? "";
  } else if (tag === "SELECT") {
    const chosen = [...el.options].find((o) => o.hasAttribute("selected"));
    if (chosen) el.value = chosen.value;
  }
}
function renderHeader() {
  if (!state || !$("#topbar")) return;
  const alert = state.summary.shedMW > 0 || state.summary.failed > 0;
  // the gooey nav keeps its own WebGL canvas and animation, so it is built once and only told where to go
  if (!$("#topbar .nav-pills")) {
    $("#topbar").innerHTML =
      `<div class="nav-logo" title="GridGuard">${logo()}<span class="sr-only">GridGuard</span></div><div class="nav-pills"><nav aria-label="Workspaces"></nav></div><div class="nav-round"></div>`;
    gooey = createGooeyNav($("#topbar .nav-pills nav"), {
      items: PAGES.map(([key, label]) => ({ label, attrs: { "data-page": key } })),
      initialIndex: Math.max(0, PAGES.findIndex(([key]) => key === ui.page)),
      size: "lg",
      color: "#d2fa02",
      colors: ["#d2fa02", "#e8ff6b", "#b9e600"],
    });
  }
  const pageIndex = PAGES.findIndex(([key]) => key === ui.page);
  if (pageIndex >= 0) gooey.go(pageIndex);
  morph($("#topbar .nav-round"), `
      <button class="round" data-action="${state.playing ? "pause" : "play"}" aria-label="${state.playing ? "Pause simulation" : "Play simulation"}" title="${state.playing ? "Pause" : "Play"}" ${ui.busy ? "disabled" : ""}>${icon(state.playing ? "pause" : "play")}</button>
      <button class="round" data-action="step" aria-label="Process next event" title="Step to next event" ${ui.busy ? "disabled" : ""}>${icon("step")}</button>
      <button class="round" data-drawer="Timeline" aria-label="Open event timeline" title="Event timeline">${icon("bell")}${alert ? '<i class="badge"></i>' : ""}</button>
      <div class="menu-root"><button class="round avatar" data-menu="more" aria-haspopup="true" aria-expanded="${ui.menu === "more"}" aria-label="Simulation menu">${logo()}</button>${ui.menu === "more" ? moreMenu() : ""}</div>`);
}
function moreMenu() {
  return `<div class="menu right" role="menu">
    <div class="menu-label">Speed</div>
    <div class="menu-speed">${[1, 2, 5].map((x) => `<button data-speed="${x}" class="${state.speed === x ? "active" : ""}" aria-pressed="${state.speed === x}">${x}x</button>`).join("")}</div>
    <button role="menuitem" data-action="reset">${icon("reset")} Reset grid</button>
    <button role="menuitem" data-action="demo">${icon("play")} Run demo</button>
    <button role="menuitem" data-action="report">${icon("download")} Download report</button>
    <button role="menuitem" data-inspector="Red-Black Tree">${icon("inspect")} Data structure inspector</button>
  </div>`;
}
function injectMenu() {
  return `<div class="menu" role="menu">
    <button role="menuitem" data-tool="node">${icon("fault")} Fail substation</button>
    <button role="menuitem" data-tool="edge">${icon("line")} Fail line</button>
    <button role="menuitem" data-tool="spike">${icon("spike")} Demand spike</button>
    <button role="menuitem" data-tool="repair">${icon("repair")} Repair queue</button>
    <label class="menu-toggle">Show weak points<input id="vulnerability-toggle" type="checkbox" ${ui.vulnerable ? "checked" : ""}></label>
    <label class="menu-toggle">Cascade protection<input id="cascade-toggle" type="checkbox" ${state.summary.cascadeEnabled ? "checked" : ""}></label>
  </div>`;
}
function shell() {
  return `<div class="frame" id="frame"><div class="city-host" id="city-host" aria-label="3D grid city. Towers are grid nodes; click one to inspect it."></div><header class="topnav" id="topbar"></header><main class="workspace" id="workspace"></main></div>`;
}
function render() {
  if (!state) return;
  const active = document.activeElement,
    focusId = active?.id,
    selection = active?.selectionStart;
  if (!$("#workspace")) $("#app").innerHTML = shell();
  const overview = ui.page === "Simulator";
  $("#frame").classList.toggle("is-overview", overview);
  renderHeader();
  const page = overview
    ? dashboard()
    : ui.page === "Vulnerability Report"
      ? vulnerabilityPage()
      : ui.page === "Benchmark"
        ? benchmarkPage()
        : ui.page === "Grid Setup"
          ? setupPage()
          : ui.page === "Comparison"
            ? comparisonPage()
            : systemPage();
  morph(
    $("#workspace"),
    (!connected
      ? '<div class="error-banner">Connection lost. Showing the last backend snapshot. <button data-action="retry">Reconnect</button></div>'
      : "") +
    page +
    (overview ? "" : footer()),
  );
  mountLive($("#workspace"));
  drawLargeMaps();
  updateCity(overview);
  if (ui.drawer) renderDrawer();
  if (focusId) {
    const target = document.getElementById(focusId);
    if (target) {
      target.focus({ preventScroll: true });
      if (
        selection != null &&
        target.setSelectionRange &&
        target.type !== "number"
      )
        try {
          target.setSelectionRange(selection, selection);
        } catch {}
    }
  }
}
let city = null,
  cityFailed = false;
function updateCity(visible) {
  if (!visible) return city?.show(false);
  if (!city && !cityFailed)
    try {
      city = createCity($("#city-host"), { onSelect: (id) => inspectNode(id) });
    } catch (error) {
      cityFailed = true;
      $("#city-host").innerHTML =
        '<p class="city-fallback">The 3D city needs WebGL, which this browser has turned off. All other panels still work.</p>';
    }
  if (!city) return;
  // a 3D problem must never take the dashboard (or the connection status) down with it
  try {
    const labels = cityLabels();
    city.update(state, positions(state.nodes), labels, ui.names ? cityNames(labels) : []);
    city.show(true);
  } catch (error) {
    console.error("GridGuard city update failed:", error);
  }
}
function cityLabels() {
  const out = [],
    seen = new Set();
  const add = (n, tone, iconName, sub) => {
    if (!n || seen.has(n.id) || out.length >= 4) return;
    seen.add(n.id);
    out.push({ id: n.id, tone, icon: icon(iconName), title: esc(n.name), sub: esc(sub) });
  };
  for (const n of state.nodes.filter((n) => n.failed)) {
    const repair = state.repairs.find((r) => r.id === n.id && r.status !== "COMPLETE");
    add(n, "red", "warning", repair ? `Failed, repair ${repair.status === "IN_PROGRESS" ? "in progress" : "queued"}` : "Failed");
  }
  for (const n of state.consumers.filter((n) => n.status === "DISCONNECTED"))
    add(state.nodes.find((x) => x.id === n.id), "red", "warning", `Disconnected, 0 of ${num(n.demandMW)} MW`);
  for (const n of state.consumers.filter((n) => n.status === "LIMITED"))
    add(state.nodes.find((x) => x.id === n.id), "lime", "shield", `Limited, ${num(n.suppliedMW)} of ${num(n.demandMW)} MW`);
  if (ui.vulnerable && ui.vulnerability)
    for (const v of ui.vulnerability.nodes.slice().sort((a, b) => b.affectedMW - a.affectedMW).slice(0, 2))
      add(state.nodes.find((x) => x.id === v.id), "lime", "shield", `Weak point, ${num(v.affectedMW)} MW exposed`);
  const top = state.consumers.slice().sort((a, b) => a.priority - b.priority)[0];
  if (top) add(state.nodes.find((x) => x.id === top.id), "green", "check", `${num(top.suppliedMW)} MW served, priority ${top.priority}`);
  const source = state.nodes.find((n) => n.type === "SOURCE");
  if (out.length < 3 && source) add(source, "green", "check", `${num(state.summary.suppliedMW)} of ${num(source.baseMW)} MW generating`);
  return out;
}
// Every building except the small feeder stubs, most important first, skipping
// the ones that already carry a status label. The city drops any that can't fit cleanly.
function cityNames(labels) {
  const labelled = new Set(labels.map((l) => l.id)),
    consumer = new Map(state.consumers.map((c) => [c.id, c]));
  const rank = (n) => (n.type === "CONSUMER" ? consumer.get(n.id)?.priority ?? 9 : n.type === "SOURCE" ? 0 : 10);
  return state.nodes
    .filter((n) => !labelled.has(n.id) && !(n.type === "JUNCTION" && /^J/.test(n.id)))
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, 60)
    .map((n) => {
      const c = consumer.get(n.id);
      const tone = n.failed || c?.status === "DISCONNECTED" ? "red" : c?.status === "LIMITED" ? "lime" : n.type === "SOURCE" ? "green" : "";
      return { id: n.id, title: esc(n.name), tone };
    });
}
function footer() {
  return `<footer class="footer"><span><strong>GridGuard</strong>, ${esc(datasetName())} with ${num(state.summary.nodes, 0)} nodes and ${num(state.summary.edges, 0)} lines</span><span>${num(state.summary.sourceMW)} MW generation, ${num(state.summary.demandMW)} MW demand, last recompute ${num(state.summary.recomputeMs, 2)} ms</span></footer>`;
}
function heading(title, text, extra = "") {
  return `<div class="page-heading"><div><h2>${title}</h2><p>${text}</p></div>${extra || `<div class="meta">${esc(datasetName())}, ${esc(state.scenario).toLowerCase()} scenario<br>Snapshot at ${esc(state.clock)}</div>`}</div>`;
}
// React Bits pieces own persistent elements. The page HTML is rebuilt every second,
// so render() leaves placeholders and these move the same live element back in.
const counters = new Map();
const marks = new Map();
function counter(key, value, digits = 1) {
  return `<span data-counter="${key}" data-value="${value}" data-digits="${digits}">${num(value, digits)}</span>`;
}
function mountLive(root) {
  root.querySelectorAll("[data-counter]").forEach((slot) => {
    const key = slot.dataset.counter, value = Number(slot.dataset.value), digits = Number(slot.dataset.digits);
    let c = counters.get(key);
    if (!c) {
      counters.set(key, (c = createCounter({ value, format: { maximumFractionDigits: digits } })));
      c.el.dataset.liveCounter = key;
    }
    slot.replaceWith(c.el);
    c.set(value);
  });
  const seen = new Set();
  root.querySelectorAll("[data-mark]").forEach((slot) => {
    const key = slot.dataset.mark, status = slot.dataset.status, progress = slot.dataset.progress === "" ? undefined : Number(slot.dataset.progress);
    seen.add(key);
    let m = marks.get(key);
    if (!m) marks.set(key, (m = createStatusMark({ status, progress, size: 18, strokeWidth: 2, doneColor: "#3ea74d", errorColor: "#e5484d" })));
    if (slot.firstElementChild !== m.el) slot.replaceChildren(m.el);
    m.set(status, progress);
  });
  if (root.querySelector(".card.tasks")) for (const key of marks.keys()) if (!seen.has(key)) marks.delete(key);
}
function dashboard() {
  const s = state.summary,
    supplied = state.consumers.filter((n) => n.status === "RESTORED").length,
    disrupted = state.consumers.length - supplied,
    sources = state.nodes.filter((n) => n.type === "SOURCE").length;
  return `<div class="overview">
  <section class="ov-left" aria-label="Grid status">
    <div class="seg${s.nodes > 999 || s.edges > 999 ? " compact" : ""}"><span class="lead"><b>${num(s.nodes, 0)}</b> Nodes</span><span><b>${num(s.edges, 0)}</b> Lines</span><span><b>${num(state.consumers.length, 0)}</b> Consumers</span><span><b>${num(sources, 0)}</b> ${sources === 1 ? "Source" : "Sources"}</span></div>
    <div class="ov-tiles">
      <div class="tile"><span class="tile-icon ok">${icon("check")}</span><span class="tile-label">Supplied</span><strong class="${supplied > 999 ? "long" : ""}">${counter("supplied", supplied, 0)}</strong></div>
      <div class="tile"><span class="tile-icon bad">${icon("warning")}</span><span class="tile-label">Disrupted</span><strong class="${disrupted > 999 ? "long" : ""}">${counter("disrupted", disrupted, 0)}</strong></div>
    </div>
    <article class="card rate">
      <header><h3>Demand served</h3><button class="arrow" data-drawer="Demand" aria-label="Open 24-hour demand forecast">${icon("arrowUp")}</button></header>
      <div class="big">${counter("coverage", s.coveragePercent)}<small>%</small></div>
      ${forecastChart()}
    </article>
    <div class="ov-pair">
      <article class="card spark">
        <header><h3>Supply served</h3><button class="arrow" data-page="Comparison" aria-label="Compare before and after">${icon("arrowUp")}</button></header>
        ${supplySpark()}
        <div class="spark-meta"><span class="pill"><i></i>${state.playing ? "Running" : "Paused"}</span><span>${num(s.suppliedMW)} MW, ${num(s.recomputeMs, 2)} ms</span></div>
        ${dayTicks()}
      </article>
      <article class="card gauge">
        <header><h3>Generation used</h3><button class="arrow" data-page="Vulnerability Report" aria-label="Open vulnerability report">${icon("arrowUp")}</button></header>
        ${gaugeSvg(s.generationUsePercent)}
        <p class="gauge-main">${num(s.suppliedMW, 0)} of ${num(s.sourceMW, 0)} MW now</p>
        <p class="gauge-sub">${s.cascadeEnabled ? `Cascade trips lines at ${num(s.cascadeThresholdPercent, 0)}%` : "Cascade protection off"}</p>
        <span class="pill${s.shedMW > 0 ? " warn" : ""}"><i></i>${s.shedMW > 0 ? `${num(s.shedMW)} MW unmet` : `${num(s.reserveMW, 0)} MW reserve`}</span>
      </article>
    </div>
    <article class="card tasks">
      <header><h3>Live events</h3><button class="arrow" data-drawer="Timeline" aria-label="Open event timeline">${icon("arrowUp")}</button></header>
      <div class="task-list">${taskRows()}</div>
    </article>
  </section>
  <section class="ov-hero" aria-label="Grid city controls">
    <div class="ov-chips">
      <span class="glass-chip">${icon("grid")} Grid city <i class="live-dot"></i><span class="live">${state.playing ? "Live" : "Paused"}</span><span class="chip-clock">${esc(state.clock)}</span></span>
      <div class="menu-root"><button class="glass-chip" data-menu="inject" aria-haspopup="true" aria-expanded="${ui.menu === "inject"}">${icon("fault")} Inject event ${icon("down", "caret")}</button>${ui.menu === "inject" ? injectMenu() : ""}</div>
    </div>
    <button class="round ov-eye${ui.names ? " on" : ""}" data-action="toggle-names" aria-pressed="${ui.names}" aria-label="${ui.names ? "Hide building names" : "Show all building names"}" title="${ui.names ? "Hide building names" : "Show all building names"}">${icon(ui.names ? "eye" : "eyeOff")}</button>
    <div class="ov-zoom"><button class="round" data-city="in" aria-label="Zoom in">${icon("plus")}</button><button class="round" data-city="center" aria-label="Reset view">${icon("target")}</button><button class="round" data-city="out" aria-label="Zoom out">${icon("minus")}</button></div>
    <div class="ov-legend"><span>Tower height = MW demand</span><span>Light lines = live power flow</span></div>
  </section>
  <section class="ov-bottom">
    ${latencyCard()}
    ${demandCard()}
  </section>
</div>`;
}
const clock24 = (t) => {
  const h = Math.floor(((t % 86400) + 86400) % 86400 / 3600);
  return `${String(h).padStart(2, "0")}:00`;
};
function forecastChart() {
  const pts = state.forecast.points;
  if (!pts.length) return "";
  const W = 420, H = 150, L = 0, R = 360, T = 10, B = 120;
  const vals = pts.map((p) => p.demandMW),
    max = Math.max(...vals) * 1.04,
    min = Math.min(...vals) * 0.9,
    y = (v) => B - ((v - min) / Math.max(1e-6, max - min)) * (B - T),
    x = (i) => L + (i / (pts.length - 1)) * (R - L);
  let d = `M${x(0)},${y(vals[0])}`;
  for (let i = 1; i < vals.length; i++) d += `H${x(i)}V${y(vals[i])}`;
  // two peak hours, at least a quarter of the day apart
  const edge = Math.max(1, Math.round(pts.length / 14));
  const order = vals.map((v, i) => i).filter((i) => i >= edge && i < vals.length - edge).sort((a, b) => vals[b] - vals[a]);
  const peaks = [order[0]];
  for (const i of order) if (Math.abs(i - peaks[0]) > pts.length / 4) { peaks.push(i); break; }
  const lowI = vals.indexOf(Math.min(...vals));
  const bw = Math.max(24, (R - L) / 13);
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const ticks = [0, 1, 2, 3].map((k) => max - (k * (max - min)) / 3.4);
  const xl = [0, 1, 2, 3, 4, 5].map((k) => Math.round((k * (pts.length - 1)) / 5));
  return `<svg class="rate-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="24-hour demand forecast; the two peak hours are hatched">
    <defs><pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#1c1b1f"/><line x1="0" y1="0" x2="0" y2="5" stroke="#8d8a92" stroke-width="1.6"/></pattern></defs>
    <line class="avg" x1="${L}" x2="${R}" y1="${y(avg)}" y2="${y(avg)}"/>
    ${peaks.map((i) => `<rect x="${x(i) - bw / 2}" y="${y(vals[i])}" width="${bw}" height="${B - y(vals[i])}" fill="url(#hatch)" stroke="#bdbbc2" stroke-width="1"/><circle cx="${x(i) - bw / 2}" cy="${y(vals[i])}" r="2.6" fill="#fff"/><circle cx="${x(i) + bw / 2}" cy="${y(vals[i])}" r="2.6" fill="#fff"/>`).join("")}
    <path class="step" d="${d}"/>
    <circle cx="${x(lowI)}" cy="${y(vals[lowI])}" r="3.4" fill="#f5b400"/>
    ${ticks.map((v) => `<text class="yl" x="${W}" y="${y(v) + 4}" text-anchor="end">${num(v, 0)}</text>`).join("")}
    ${xl.map((i) => `<text class="xl" x="${Math.min(R - 10, Math.max(L + 18, x(i)))}" y="${H - 4}" text-anchor="middle">${clock24(pts[i].time)}</text>`).join("")}
  </svg>`;
}
const supplyHistory = [];
function recordHistory() {
  if (!state) return;
  const last = supplyHistory.at(-1);
  if (last && last.time === state.time && last.mw === state.summary.suppliedMW) return;
  if (last && state.time < last.time) supplyHistory.length = 0;
  supplyHistory.push({ time: state.time, mw: state.summary.suppliedMW });
  if (supplyHistory.length > 6) supplyHistory.shift();
}
function supplySpark() {
  const h = supplyHistory.length > 1
    ? supplyHistory
    : [{ mw: state.before.suppliedMW }, { mw: state.summary.suppliedMW }];
  const W = 200, H = 96, vals = h.map((p) => p.mw),
    max = Math.max(...vals, state.summary.demandMW), min = Math.min(...vals) * 0.9,
    x = (i) => 6 + (i / Math.max(1, vals.length - 1)) * (W - 12),
    y = (v) => H - 8 - ((v - min) / Math.max(1e-6, max - min)) * (H - 20);
  const grid = [0, 1, 2, 3].map((k) => `<line x1="${6 + k * 63}" x2="${6 + k * 63}" y1="2" y2="${H - 2}"/><line x1="6" x2="${W - 6}" y1="${4 + k * 29}" y2="${4 + k * 29}"/>`).join("");
  return `<svg class="spark-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Supplied MW over the last ${vals.length} simulation updates">
    <g class="sgrid">${grid}</g>
    <polyline points="${vals.map((v, i) => `${x(i)},${y(v)}`).join(" ")}"/>
    ${vals.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="${i === vals.length - 1 ? 4 : 2.6}" class="${i === vals.length - 1 ? "last" : ""}"/>`).join("")}
  </svg>`;
}
function dayTicks() {
  const frac = (((state.time % 86400) + 86400) % 86400) / 86400,
    n = 40, at = Math.round(frac * (n - 1));
  return `<div class="day-ticks" role="img" aria-label="Simulation time of day ${esc(state.clock)}">${Array.from({ length: n }, (_, i) => `<i class="${Math.abs(i - at) <= 1 ? "on" : ""}"></i>`).join("")}<span class="knob" style="left:${(at / (n - 1)) * 100}%"></span></div><div class="tick-labels"><span>12AM</span><span>11PM</span></div>`;
}
function gaugeSvg(pct) {
  const p = Math.max(0, Math.min(100, pct)),
    cx = 80, cy = 78, r = 62, a0 = 205, a1 = -25,
    pt = (a, rr = r) => [cx + rr * Math.cos((a * Math.PI) / 180), cy - rr * Math.sin((a * Math.PI) / 180)];
  let dots = "", ticks = "";
  for (let k = 0; k <= 60; k++) {
    const a = a0 + ((a1 - a0) * k) / 60, [x, y] = pt(a);
    dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="0.9"/>`;
  }
  const end = a0 + ((a1 - a0) * p) / 100;
  for (let a = Math.max(end + 70, a0 + (a1 - a0) * 0.42); a >= end && p > 0; a -= 1.6) {
    const [x1, y1] = pt(a, r - 1), [x2, y2] = pt(a, r + 9);
    ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
  }
  const [lx, ly] = pt(a0), [rx, ry] = pt(a1);
  return `<svg class="gauge-svg" viewBox="0 0 160 112" role="img" aria-label="${num(p, 0)}% of generation capacity in use">
    <g class="gdots">${dots}</g><g class="gticks">${ticks}</g>
    <circle class="gend" cx="${lx}" cy="${ly}" r="7"/><text class="gendt" x="${lx}" y="${ly + 3}" text-anchor="middle">0</text>
    <circle class="gend" cx="${rx}" cy="${ry}" r="7"/><text class="gendt" x="${rx}" y="${ry + 2.5}" text-anchor="middle" style="font-size:5.5px">100</text>
    <text class="gval" x="${cx - 4}" y="${cy + 14}" text-anchor="middle">${num(p, 0)}</text><text class="gpct" x="${cx + 26}" y="${cy + 18}">%</text>
  </svg>`;
}
function taskRows() {
  const rows = [];
  // a repair keeps one status mark from queued, through its progress arc, to the restored tick
  const repairKey = (r) => `repair-${r.id}-${r.start}`;
  for (const r of state.repairs.filter((r) => r.status !== "COMPLETE").slice(0, 2)) {
    const running = r.status === "IN_PROGRESS" && r.due > r.start;
    rows.push({
      key: repairKey(r),
      status: running ? "running" : "pending",
      progress: running ? Math.min(1, Math.max(0, (state.time - r.start) / (r.due - r.start))) : "",
      text: `Repair ${r.id}`,
      meta: r.due >= 0 ? `due ${clockOf(r.due)}` : "waiting",
      pill: running ? "In progress" : "Queued",
      tone: "warn",
    });
  }
  state.events.forEach((e, i) => (e.seq = i));
  for (const e of state.events.slice().reverse()) {
    if (rows.length >= 5) break;
    const k = e.kind,
      fault = k.includes("FAULT") || k.includes("TRIP");
    let key = `event-${e.seq}-${k}`;
    if (k === "REPAIR_COMPLETE") {
      const id = e.message.split(" ")[0];
      const r = state.repairs.filter((r) => r.id === id && r.status === "COMPLETE" && Math.abs(r.due - e.time) < 1).at(-1);
      if (r) key = repairKey(r);
    }
    rows.push({
      key,
      status: fault ? "failed" : k.includes("REPAIR") ? "done" : "pending",
      progress: "",
      text: e.message,
      meta: e.clock.slice(0, 5),
      pill: k.includes("REPAIR") ? "Done" : fault ? "Fault" : k === "DEMAND_SPIKE" ? "Spike" : "Logged",
      tone: fault ? "bad" : "",
    });
  }
  if (!rows.length) return '<p class="empty">No events yet. Inject a fault to start the story.</p>';
  return rows.map((r) => `<div class="task"><span class="task-mark" data-mark="${esc(r.key)}" data-status="${r.status}" data-progress="${r.progress}"></span><span class="task-text">${esc(r.text)}</span><span class="task-meta">${esc(r.meta)}</span><span class="pill small ${r.tone}">${r.pill}</span></div>`).join("");
}
function clockOf(seconds) {
  const t = ((seconds % 86400) + 86400) % 86400;
  return `${String(Math.floor(t / 3600)).padStart(2, "0")}:${String(Math.floor((t % 3600) / 60)).padStart(2, "0")}`;
}
function shortName(name) {
  const m = /^Residential Area (\d+)/.exec(name);
  if (m) return `Res. ${m[1]}`;
  return name.length <= 10 ? name : name.split(" ")[0];
}
function latencyCard() {
  const before = new Map(state.before.consumers.map((n) => [n.id, n]));
  const list = state.consumers.slice().sort((a, b) => a.priority - b.priority || b.demandMW - a.demandMW).slice(0, 6);
  const fmt = (v) => `${v > 0.05 ? "+" : ""}${num(v)}`;
  return `<article class="card latency">
    <header><h3>Recompute time</h3><button class="arrow" data-inspector="Graph" aria-label="Open data structure inspector">${icon("arrowUp")}</button></header>
    <div class="big">${counter("recompute", state.summary.recomputeMs, 2)}<small>ms</small></div>
    <div class="lat-grid" style="--cols:${list.length}">
      <span class="lat-h">MW now</span>${list.map((n) => `<span class="lat-h">${esc(shortName(n.name))}</span>`).join("")}
      <span class="lat-row"><span class="pill key">Supplied</span>${list.map((n) => `<span class="pill ${n.suppliedMW < n.demandMW - 0.05 ? "hl" : ""}">${num(n.suppliedMW)}</span>`).join("")}</span>
      <span class="lat-row"><span class="pill key">Change</span>${list.map((n) => { const d = n.suppliedMW - (before.get(n.id)?.suppliedMW ?? n.suppliedMW); return `<span class="pill ${Math.abs(d) > 0.05 ? "hl" : ""}">${fmt(d)}</span>`; }).join("")}</span>
    </div>
  </article>`;
}
function demandCard() {
  const pts = state.forecast.points,
    idx = [0, 1, 2, 3, 4, 5].map((k) => Math.round((k * (pts.length - 1)) / 5)),
    vals = idx.map((i) => pts[i]?.demandMW ?? 0),
    max = Math.max(...vals), min = Math.min(...vals);
  const step = Math.max(1, Math.floor(pts.length / 64));
  const bars = pts.filter((_, i) => i % step === 0).slice(0, 64),
    bmax = Math.max(...bars.map((p) => p.demandMW)), bmin = Math.min(...bars.map((p) => p.demandMW));
  return `<article class="card spend">
    <header><h3>Demand now</h3><button class="arrow" data-drawer="Demand" aria-label="Open 24-hour demand forecast">${icon("arrowUp")}</button></header>
    <div class="big xl">${counter("demand", state.summary.demandMW)}<small>MW</small></div>
    <div class="checkpoints">${vals.map((v, k) => { const prev = k ? vals[k - 1] : state.summary.demandMW, ch = ((v - prev) / Math.max(1e-6, prev)) * 100, up = ch > 0.05; return `<div class="cp" style="--lift:${max === min ? 0 : ((v - min) / (max - min)) * 26}px"><b>${num(v, 0)}</b><span class="${up ? "up" : ""}">${up ? "+" : ""}${num(ch, 0)}%</span><i class="${up ? "up" : ""}"></i><small>${clock24(pts[idx[k]].time)}</small></div>`; }).join("")}</div>
    <div class="bar-strip" aria-hidden="true">${bars.map((p) => `<i style="height:${20 + ((p.demandMW - bmin) / Math.max(1e-6, bmax - bmin)) * 80}%"></i>`).join("")}</div>
  </article>`;
}
const demoPositions = {
  P1: [60, 210],
  S1: [210, 110],
  S2: [210, 300],
  S3: [395, 65],
  S4: [395, 255],
  S5: [565, 165],
  J1: [475, 65],
  H1: [680, 65],
  J2: [495, 290],
  I1: [680, 290],
  J3: [265, 165],
  R1: [345, 165],
  J4: [565, 225],
  R2: [565, 315],
  J5: [210, 355],
  R3: [210, 410],
  J6: [435, 350],
  R4: [435, 415],
  J7: [395, 180],
  J8: [650, 210],
};
function positions(nodes) {
  if (state.dataset === "demo")
    return new Map(nodes.map((n) => [n.id, demoPositions[n.id]]));
  const columns = Math.ceil(Math.sqrt(nodes.length * 1.6)),
    rows = Math.ceil(nodes.length / columns);
  return new Map(
    nodes.map((n, i) => [
      n.id,
      [
        40 + ((i % columns) * 700) / Math.max(1, columns - 1),
        35 + (Math.floor(i / columns) * 365) / Math.max(1, rows - 1),
      ],
    ]),
  );
}
function networkMap(mini = false, before = false) {
  const nodes = state.nodes;
  if (nodes.length > 100)
    return `<div class="map"><canvas data-network="${before ? "before" : "current"}" aria-label="Complete ${esc(state.dataset)} network canvas"></canvas><div class="large-map-note">Full topology. Use the simulation tools to pick a node or line.</div></div>`;
  const pos = positions(nodes),
    previous = new Map(state.before.consumers.map((n) => [n.id, n]));
  const critical = new Set(ui.vulnerability?.nodes.map((n) => n.id) || []),
    bridges = new Set(ui.vulnerability?.bridges.map((e) => e.id) || []);
  let edges = "";
  for (const e of state.edges) {
    const a = pos.get(e.from),
      b = pos.get(e.to);
    if (!a || !b) continue;
    const live = Math.abs(e.flowMW) > 0.000001;
    const color = before
      ? C.dead
      : !e.active
        ? C.red
        : ui.vulnerable && bridges.has(e.id)
          ? C.amber
          : e.rerouted
            ? C.steel
            : live
              ? C.text
              : C.dead;
    const x = (a[0] + b[0]) / 2,
      y = (a[1] + b[1]) / 2;
    edges += `<g><line tabindex="0" role="button" aria-label="Inspect line ${esc(e.id)}" class="edge ${!before && !e.active ? "failed" : ""} ${!before && e.active && live ? "live" : ""}" data-edge="${esc(e.id)}" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${color}"><title>${esc(e.id)}: ${esc(e.from)} ↔ ${esc(e.to)}, ${num(e.flowMW)} / ${num(e.capacityMW)} MW</title></line>${!mini && !before ? `<text class="edge-label" x="${x + 4}" y="${y - 5}" fill="${color}">${num(e.flowMW)}/${num(e.capacityMW)}</text>` : ""}</g>`;
  }
  const marks = nodes
    .map((n) => {
      const p = pos.get(n.id);
      if (!p) return "";
      const v = before && previous.has(n.id) ? previous.get(n.id) : n;
      const failed = !before && n.failed;
      const color =
        failed || v.status === "DISCONNECTED"
          ? C.red
          : v.status === "LIMITED"
            ? C.amber
            : ui.vulnerable && critical.has(n.id)
              ? C.amber
              : C.green;
      const feeder = n.type === "JUNCTION" && n.id.startsWith("J"),
        r = feeder ? 9 : 18;
      const shape =
        n.type === "SOURCE"
          ? `<rect class="node-shape" x="-${r}" y="-${r}" width="${r * 2}" height="${r * 2}" rx="2"/>`
          : n.type === "JUNCTION"
            ? `<path class="node-shape" d="M0 -${r} ${r * 0.86} -${r / 2} ${r * 0.86} ${r / 2} 0 ${r} -${r * 0.86} ${r / 2} -${r * 0.86} -${r / 2}Z"/>`
            : `<circle class="node-shape" r="${r}"/>`;
      return `<g class="network-node ${failed ? "failed" : ""}" style="color:${color}" transform="translate(${p[0]} ${p[1]})" data-node="${esc(n.id)}" tabindex="0" role="button" aria-label="Inspect ${esc(n.name)}"><title>${esc(n.name)}, ${esc(v.status)}${n.type === "CONSUMER" ? `, ${num(v.suppliedMW)} / ${num(v.demandMW)} MW` : ""}, island ${n.island}</title>${failed ? '<circle class="halo" r="24"/>' : ""}${shape}<text class="node-text" text-anchor="middle" dominant-baseline="central" style="font-size:${feeder ? 7 : 12}px">${n.type === "SOURCE" ? "ϟ" : esc(n.id)}</text>${!feeder && n.type !== "JUNCTION" ? `<text class="network-label" text-anchor="middle" y="${r + 17}">${esc(n.type === "CONSUMER" ? n.name : n.id)}</text><text class="network-value" text-anchor="middle" y="${r + 32}">${n.type === "SOURCE" ? `${num(n.baseMW)} MW` : n.type === "CONSUMER" ? `${num(v.suppliedMW)} / ${num(v.demandMW)} MW` : ""}</text>` : ""}</g>`;
    })
    .join("");
  return `<div class="map"><svg viewBox="0 0 780 470" role="img" aria-label="Grid topology. Green lamps are powered, amber limited, red disconnected.">${edges}${marks}</svg></div>`;
}
function drawLargeMaps() {
  document.querySelectorAll("canvas[data-network]").forEach((canvas) => {
    const box = canvas.getBoundingClientRect(),
      scale = devicePixelRatio || 1;
    canvas.width = box.width * scale;
    canvas.height = box.height * scale;
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    const pos = positions(state.nodes),
      sx = box.width / 780,
      sy = box.height / 470;
    ctx.lineWidth = 0.45;
    for (const e of state.edges) {
      const a = pos.get(e.from),
        b = pos.get(e.to);
      ctx.strokeStyle = e.active ? "#5a5a5a" : C.red;
      ctx.beginPath();
      ctx.moveTo(a[0] * sx, a[1] * sy);
      ctx.lineTo(b[0] * sx, b[1] * sy);
      ctx.stroke();
    }
    for (const n of state.nodes) {
      const p = pos.get(n.id);
      ctx.fillStyle =
        n.failed || n.status === "DISCONNECTED"
          ? C.red
          : n.status === "LIMITED"
            ? C.amber
            : C.green;
      ctx.fillRect(p[0] * sx - 1, p[1] * sy - 1, 3, 3);
    }
  });
}
function eventRows() {
  return state.events
    .slice()
    .reverse()
    .map(
      (e) =>
        `<div class="event-row ${e.kind.includes("FAULT") ? "fault" : e.kind.includes("REPAIR") ? "repair" : e.kind === "DEMAND_SPIKE" ? "spike" : ""}"><time class="mono">${esc(e.clock)}</time><b>${esc(e.kind.replaceAll("_", " "))}</b><span>${esc(e.message)}</span></div>`,
    )
    .join("");
}
function repairsView() {
  return state.repairs.length
    ? `<div class="scroll-list">${state.repairs.map((r) => `<div class="info-row"><div><strong>${esc(r.id)}</strong> <span class="muted">· ${r.type}</span><p class="small muted" style="margin:6px 0">${r.due >= 0 ? `Due at simulation second ${num(r.due, 0)}` : "Waiting for crew"}</p></div>${chip(r.status.replaceAll("_", " "), r.status === "COMPLETE" ? "" : r.status === "IN_PROGRESS" ? "warning" : "info")}</div>`).join("")}</div>`
    : '<div class="empty">No repair tasks. The grid is operational.</div>';
}
function demandChart() {
  const points = state.forecast.points,
    values = points.map((p) => p.demandMW),
    max = Math.max(...values, 1) * 1.15,
    start = points[0].time,
    end = points.at(-1).time;
  const path = points
    .map(
      (p, i) =>
        `${i ? "L" : "M"}${40 + ((p.time - start) / (end - start)) * 820},${91 - (p.demandMW / max) * 75}`,
    )
    .join(" ");
  return `<svg class="chart" viewBox="0 0 900 120" role="img" aria-label="Backend 24-hour demand forecast in MW">${[0, 0.5, 1].map((t) => `<line class="gridline" x1="40" x2="860" y1="${91 - t * 75}" y2="${91 - t * 75}"/><text x="2" y="${95 - t * 75}">${num(max * t, 0)}</text>`).join("")}<path d="${path}" fill="none" stroke="#d2fa02" stroke-width="1.75"/>${points
    .filter((_, i) => i % 6 === 0)
    .map(
      (p) =>
        `<text x="${40 + ((p.time - start) / (end - start)) * 820}" y="113" text-anchor="middle">${clock24(p.time)}</text>`,
    )
    .join("")}</svg>`;
}
function vulnerabilityPage() {
  const v = ui.vulnerability;
  return (
    heading(
      "Vulnerability Report",
      "Identify weak points before they become outages.",
    ) +
    `<div class="stats-grid"><section class="panel stat-card danger-card"><div class="muted">Critical nodes</div><strong class="mono red">${v ? num(v.nodes.length, 0) : "—"}</strong><p>Articulation points in the surviving grid.</p></section><section class="panel stat-card warning-card"><div class="muted">Single-point-of-failure lines</div><strong class="mono amber">${v ? num(v.bridges.length, 0) : "—"}</strong><p>Bridges with no alternate connection.</p></section></div><div class="two-column"><section class="panel"><div class="panel-head"><div><h3>Vulnerable assets</h3><p>Select an asset to inspect its exposure</p></div><button class="primary" data-action="vulnerabilities">Refresh analysis</button></div>${v ? `<div class="table-wrap"><table><thead><tr><th>Node / Line</th><th>Type</th><th>Areas losing source connectivity</th><th>Demand exposed</th><th></th></tr></thead><tbody>${[...v.nodes.map((n) => ({ ...n, type: "node" })), ...v.bridges.map((n) => ({ ...n, type: "edge" }))].map((n) => `<tr><td class="mono">${esc(n.id)}</td><td>${n.type === "node" ? "Articulation" : "Bridge"}</td><td>${n.areasAffected.map((id) => esc(state.nodes.find((c) => c.id === id)?.name || id)).join(", ") || "No new source loss"}</td><td class="mono">${num(n.affectedMW)} MW</td><td><button data-fail-id="${esc(n.id)}" data-fail-type="${n.type}" class="${n.affectedMW > 0 ? "danger" : ""}">Simulate failure</button></td></tr>`).join("")}</tbody></table></div><p class="panel-note">${esc(v.basis)}</p>` : ui.vulnerabilityError ? `<div class="empty">Analysis failed: ${esc(ui.vulnerabilityError)}</div>` : '<div class="loading-line"><span class="spinner"></span> Computing articulation points and bridges…</div>'}</section><section class="panel"><div class="panel-head"><div><h3>Network exposure</h3><p>Connectivity analysis, current surviving topology</p></div></div><div class="mini-map">${networkMap(true)}</div><div class="panel-body"><div class="selected-info"><h4>What “affected” means</h4><p class="muted small">A consumer currently connected to a source would lose every source path if this asset failed. This is a connectivity report; capacity shortages are measured by the failure simulation.</p></div></div></section></div>`
    + contingencyPanel()
  );
}
function contingencyPanel() {
  const c = ui.contingency;
  return `<section class="panel stacked"><div class="panel-head"><div><h3>N−1 contingency ranking</h3><p>Priority-tiered Dinic flow rerun independently for each candidate.</p></div><button class="primary" data-action="contingencies" ${ui.contingencyBusy ? "disabled" : ""}>${ui.contingencyBusy ? "Running…" : c ? "Rerun N−1 analysis" : "Run N−1 analysis"}</button></div>${ui.contingencyBusy ? '<div class="loading-line"><span class="spinner"></span> Rerunning max-flow for every candidate…</div>' : c ? `<p class="panel-note">${esc(c.basis)}, ${esc(c.scope)}</p><div class="table-wrap"><table><thead><tr><th>Rank</th><th>Asset</th><th>Type</th><th>Supply after failure</th><th>Lost supply</th></tr></thead><tbody>${c.ranked.slice(0,20).map((r,i) => `<tr><td>${i+1}</td><td class="mono">${esc(r.id)}</td><td>${esc(r.type)}</td><td class="mono">${num(r.suppliedMW)} MW</td><td class="mono ${r.lostMW ? "red" : "green"}">${num(r.lostMW)} MW</td></tr>`).join("")}</tbody></table></div>` : '<p class="panel-note">Runs real max-flow recomputations; benchmark-sized grids use a documented bounded candidate scope.</p>'}</section>`;
}
function bars(data, keys, labels) {
  const max =
    Math.max(...data.flatMap((d) => keys.map((k) => d[k])), 0.01) * 1.18;
  return `<svg viewBox="0 0 600 250" role="img" aria-label="Measured benchmark timings in milliseconds">${[0, 0.25, 0.5, 0.75, 1].map((t) => `<line x1="42" x2="585" y1="${208 - t * 175}" y2="${208 - t * 175}" stroke="#262626"/><text x="0" y="${212 - t * 175}">${num(max * t, 1)}</text>`).join("")}${data
    .map((d, i) => {
      const x = 110 + i * 180;
      return (
        keys
          .map((k, j) => {
            const h = (d[k] / max) * 175;
            return `<rect x="${x + j * 43}" y="${208 - h}" width="30" height="${Math.max(0.6, h)}" fill="${j ? "#5a5a5a" : "#ececec"}"/><text x="${x + j * 43 + 15}" y="${198 - h}" text-anchor="middle">${num(d[k], 2)}</text>`;
          })
          .join("") +
        `<text x="${x + 36}" y="235" text-anchor="middle">${esc(labels[i])}</text>`
      );
    })
    .join("")}</svg>`;
}
function benchmarkPage() {
  const b = ui.benchmark;
  return (
    heading(
      "Benchmark",
      "Compare event queues and failure recovery at scale. Measured C workloads.",
      `<button class="primary" data-action="benchmark" ${ui.benchBusy ? "disabled" : ""}>${ui.benchBusy ? "Running measured workloads…" : "Run benchmark"}</button>`,
    ) +
    `<div class="equal-columns"><section class="panel"><div class="panel-head"><div><h3>Fibonacci heap vs Binary heap</h3><p>Insert and extract, in milliseconds. Lower is better</p></div></div><div class="legend"><span><i style="background:var(--text)"></i>Fibonacci heap</span><span><i style="background:var(--slate)"></i>Binary heap</span></div><div class="bench-chart">${
      b
        ? bars(
            b.heaps,
            ["fibMs", "binaryMs"],
            b.heaps.map((x) => `${num(x.operations, 0)} ops`),
          )
        : '<div class="empty">Run a benchmark to obtain measurements.</div>'
    }</div><p class="panel-note">No illustrative timings. Allocation costs are included.</p></section><section class="panel"><div class="panel-head"><div><h3>Recompute time after failure</h3><p>Complete priority allocation and structure rebuild</p></div></div><div class="legend"><span><i style="background:var(--text)"></i>Median</span><span><i style="background:var(--slate)"></i>Maximum</span></div><div class="bench-chart">${
      b
        ? bars(
            b.recompute,
            ["medianMs", "maxMs"],
            b.recompute.map((x) => `${num(x.nodes, 0)} nodes`),
          )
        : '<div class="empty">No measured results yet.</div>'
    }</div><p class="panel-note">Interactive target: under 200 ms on the 1000-node grid.</p></section></div><div class="two-column lower"><section class="panel"><div class="panel-head"><div><h3>Operations &amp; asymptotic complexity</h3><p>Heap bounds are amortized where marked</p></div></div><table><thead><tr><th>Operation</th><th>Fibonacci heap</th><th>Binary heap</th></tr></thead><tbody><tr><td>Insert</td><td class="mono cyan">O(1) amortized</td><td class="mono">O(log n)</td></tr><tr><td>Extract minimum</td><td class="mono cyan">O(log n) amortized</td><td class="mono">O(log n)</td></tr><tr><td>Decrease key</td><td class="mono cyan">O(1) amortized</td><td>Not used by this benchmark</td></tr><tr><td>Dinic max-flow</td><td colspan="2" class="mono">O(V²E) per invocation</td></tr></tbody></table><p class="panel-note">A sink is added for each consumer in RB-tree order on the persistent residual graph.</p></section><section class="panel"><div class="panel-head"><h3>Benchmark runner</h3>${chip(ui.benchBusy ? "Running" : b ? "Measured" : "Ready", ui.benchBusy ? "info" : "")}</div><div class="panel-body">${ui.benchBusy ? '<div class="loading-line"><span class="spinner"></span> Running C benchmarks…</div>' : b ? `<p class="mono small">${esc(b.environment)}</p><p class="muted small">Seed ${b.seed}, ${b.repetitions} trials, medians</p>${b.notes.map((n) => `<p class="muted small">${esc(n)}</p>`).join("")}<button data-action="download-benchmark">Download measured JSON</button>` : '<p class="muted">Measurements appear after the run completes.</p>'}</div></section></div>`
  );
}
function setupPage() {
  return (
    heading(
      "Grid Setup",
      "Load a bundled grid or import CSV files. Validation runs in the C backend.",
      `<div class="dataset-select"><select id="dataset-select" aria-label="Dataset">${[
        ["demo", "Teaching demo"],
        ["ieee14", "IEEE 14-bus adaptation"],
        ["random100", "Random, 100 nodes"],
        ["random1000", "Random, 1,000 nodes"],
        ["random5000", "Random, 5,000 nodes"],
      ]
        .map(
          ([v, t]) =>
            `<option value="${v}" ${state.dataset === v ? "selected" : ""}>${t}</option>`,
        )
        .join(
          "",
        )}</select><button class="primary" data-action="load-dataset">Load grid</button></div>`,
    ) +
    `<div class="setup-grid"><section class="panel file-card"><div><h3>nodes.csv</h3><span class="muted small">${ui.nodesFile ? esc(ui.nodesFile.name) : "Choose node data"}</span></div><input id="nodes-upload" type="file" accept=".csv,text/csv" aria-label="Upload nodes.csv"></section><section class="panel file-card"><div><h3>edges.csv</h3><span class="muted small">${ui.edgesFile ? esc(ui.edgesFile.name) : "Choose edge data"}</span></div><input id="edges-upload" type="file" accept=".csv,text/csv" aria-label="Upload edges.csv"></section><section class="panel preview"><div class="panel-head"><div><h3>Loaded graph preview</h3><p>Current validated network</p></div>${chip("Valid grid")}</div><div class="mini-map">${networkMap(true)}</div><div class="panel-body"><div class="supply-stats"><div><span class="label">Nodes</span><strong class="mono">${state.summary.nodes}</strong></div><div><span class="label">Links</span><strong class="mono">${state.summary.edges}</strong></div></div><div class="notice">${state.notices.map(esc).join("<br>")}</div></div></section><section class="panel"><div class="panel-head"><div><h3>Nodes preview</h3><p class="mono">id, name, type, value_MW, priority</p></div></div><div class="table-wrap"><table><thead><tr><th>ID</th><th>Type</th><th>Base MW</th><th>Priority</th></tr></thead><tbody>${state.nodes.map((n) => `<tr><td class="mono">${esc(n.id)}</td><td>${n.type}</td><td class="mono">${num(n.baseMW)}</td><td>${n.priority}</td></tr>`).join("")}</tbody></table></div></section><section class="panel"><div class="panel-head"><div><h3>Edges preview</h3><p class="mono">from, to, capacity_MW</p></div></div><div class="table-wrap"><table><thead><tr><th>From</th><th>To</th><th>Capacity MW</th></tr></thead><tbody>${state.edges.map((e) => `<tr><td class="mono">${esc(e.from)}</td><td class="mono">${esc(e.to)}</td><td class="mono">${num(e.capacityMW)}</td></tr>`).join("")}</tbody></table></div></section><section class="panel" style="grid-column:1 / -1"><div class="panel-head"><div><h3>CSV validation</h3><p>Checks for unique IDs, known endpoints, positive line capacities and valid consumer priorities</p></div><button class="primary" data-action="import" ${!ui.nodesFile || !ui.edgesFile ? "disabled" : ""}>Validate &amp; apply grid</button></div><p class="panel-note">Files are parsed by C. A failed import preserves the running grid. CSV supports quoted fields and CRLF; embedded newlines inside fields are unsupported.</p></section></div>`
  );
}
function comparisonPage() {
  const b = state.before,
    s = state.summary;
  return (
    heading(
      "Before / after comparison",
      "Compare the captured pre-event state with the current simulation snapshot.",
    ) +
    `<div class="notice">Coverage measures supplied MW relative to demand. Compare the last captured pre-event snapshot with the current allocation.</div><div class="equal-columns"><section class="panel"><div class="panel-head"><div><h3>Before the event</h3><p>Snapshot captured before the most recent fault or spike</p></div>${chip(`${num(b.coveragePercent)}% MW served`, "info")}</div><div class="table-wrap"><table><thead><tr><th>Consumer</th><th>Supplied / demanded</th><th>Status</th></tr></thead><tbody>${b.consumers.map((n) => `<tr><td>${esc(state.nodes.find((x) => x.id === n.id)?.name || n.id)}</td><td class="mono">${num(n.suppliedMW)} / ${num(n.demandMW)} MW</td><td>${chip(n.status.charAt(0) + n.status.slice(1).toLowerCase(), n.status)}</td></tr>`).join("")}</tbody></table></div></section><section class="panel"><div class="panel-head"><div><h3>Current priority allocation</h3><p>Dinic max-flow on the surviving graph</p></div>${chip(`${num(s.coveragePercent)}% MW served`, s.shedMW > 0 ? "warning" : "")}</div><div class="mini-map">${networkMap(true)}</div><div class="panel-body">${state.consumers.map((n) => `<div class="info-row"><span>${esc(n.name)}</span><span class="mono ${n.status === "RESTORED" ? "green" : n.status === "LIMITED" ? "amber" : "red"}">${num(n.suppliedMW)} / ${num(n.demandMW)} MW</span></div>`).join("")}</div></section></div><section class="panel comparison-summary"><div><span class="muted">MW coverage</span><strong class="mono">${num(b.coveragePercent)}% <span class="muted">→</span> <span class="cyan">${num(s.coveragePercent)}%</span></strong><p>Supplied / demanded MW</p></div><div><span class="muted">Demand served</span><strong class="mono">${num(b.suppliedMW)} <span class="muted">→</span> <span class="cyan">${num(s.suppliedMW)}</span></strong><p>MW from backend snapshots</p></div><div><span class="muted">Unmet demand</span><strong class="mono amber">${num(s.shedMW)} MW</strong><p>Priority allocation preserves higher tiers</p></div><div><span class="muted">Surviving islands</span><strong class="mono">${s.islands}</strong><p>DSU rebuilt after graph changes</p></div></section>`
  );
}
function systemPage() {
  const disconnected = state.consumers.find((n) => n.status === "DISCONNECTED");
  return (
    heading(
      "System states & demo",
      "Run a guided failure sequence and export the actual simulation state.",
    ) +
    `<div class="state-grid"><section class="panel state-card"><span class="label">Dataset</span><div class="state-icon">${icon("upload")}</div><h3>${esc(datasetName().replace(/^./, (c) => c.toUpperCase()))} loaded</h3><p>${state.summary.nodes} nodes and ${state.summary.edges} links from backend CSV validation.</p><button class="primary" data-action="sample">Load sample grid</button></section><section class="panel state-card"><span class="label">Recomputation</span><div class="state-icon">${icon("spike")}</div><h3>${num(state.summary.recomputeMs, 2)} ms</h3><p>Last measured demand, DSU, residual flow, RB tree and overload ranking recomputation.</p>${chip("Backend measurement", "info")}</section><section class="panel state-card"><span class="label">Connectivity</span><div class="state-icon ${disconnected ? "red" : "green"}">${icon(disconnected ? "warning" : "check")}</div><h3>${disconnected ? "No supply to consumer" : "Consumers supplied"}</h3><p>${disconnected ? `${esc(disconnected.name)}, ${num(disconnected.suppliedMW)} / ${num(disconnected.demandMW)} MW` : `${num(state.summary.suppliedMW)} / ${num(state.summary.demandMW)} MW served`}</p><button data-page="Vulnerability Report">Inspect vulnerability report</button></section></div><div class="two-column"><section class="panel"><div class="panel-head"><div><h3>Scripted failure sequence</h3><p>Normal → S4 failure → demand spike → crew restoration</p></div><button class="primary with-icon" data-action="demo">${icon("play")} Run demo</button></div><div class="panel-body"><div class="sequence">${[
      ["Load grid", "Validate the teaching network"],
      ["Fail S4", "Detect islands and reroute"],
      ["Spike demand", "Allocate hospital priority first"],
      ["Repair & restore", "Crew completes the repair"],
    ]
      .map(
        ([a, b], i) =>
          `<div><strong>${i + 1}</strong><h4>${a}</h4><small>${b}</small></div>`,
      )
      .join(
        "",
      )}</div><p class="muted small">The C event queue owns every transition. Play, pause and step work throughout the sequence.</p><div class="notice">${esc(state.events.at(-1)?.message || "")}</div></div></section><section class="panel"><div class="panel-head"><div><h3>Download report</h3><p>Current snapshot at ${esc(state.clock)}</p></div>${chip("Ready")}</div><div class="panel-body export-links"><button data-action="events-csv">${icon("download")}<span>Event timeline<small>CSV, timestamped backend log</small></span></button><button data-action="status-csv">${icon("download")}<span>Consumer status<small>CSV, supply, demand, priority and status</small></span></button><button class="primary" data-action="report">${icon("download")}<span>Full incident report<small>JSON, topology, events, forecast and current state</small></span></button></div></section></div>`
  );
}

async function loadVulnerabilities() {
  const version = detailVersion;
  try {
    const v = await api("vulnerabilities");
    if (version !== detailVersion) return;
    ui.vulnerability = v;
    ui.vulnerabilityError = null;
  } catch (e) {
    if (version !== detailVersion) return;
    ui.vulnerabilityError = e.message;
    notify(e.message, true);
  }
  if (ui.page === "Vulnerability Report" || ui.vulnerable) render();
}
async function loadContingencies() {
  if (ui.contingencyBusy) return;
  const version = detailVersion;
  ui.contingencyBusy = true;
  render();
  try {
    const c = await api("contingencies");
    if (version === detailVersion) ui.contingency = c;
  } catch (e) {
    notify(e.message, true);
  } finally {
    ui.contingencyBusy = false;
    render();
  }
}
async function navigate(page) {
  ui.page = page;
  render();
  if (page === "Vulnerability Report" && !ui.vulnerability)
    await loadVulnerabilities();
}
function closeModal() {
  ui.modal = null;
  ui.drawer = null;
  $("#modal-root").innerHTML = "";
}
function dialog(title, body, action = "confirm-fault", label = "Inject fault", tags = "") {
  ui.modal = action;
  const danger = action === "confirm-fault" || action === "inspect-fail" || action === "inspect-edge-fail";
  $("#modal-root").innerHTML =
    `<div class="dialog-overlay"><section class="approval" role="dialog" aria-modal="true" aria-label="${esc(title)}">${tags ? `<div class="tags">${tags}</div>` : ""}<header><h3>${title}</h3><button class="close" data-action="close-modal" aria-label="Close dialog">${icon("close")}</button></header><div class="dialog-body">${body}<div class="approval-actions"><button class="btn-reject" data-action="close-modal">${icon("close")} Cancel</button>${danger ? '<span class="hold-slot"></span>' : `<button class="btn-approve" data-action="${action}">${label}</button>`}</div></div></section></div>`;
  if (danger) {
    const hold = createHoldButton({
      label: `Hold to ${label.toLowerCase()}`,
      doneLabel: action === "inspect-edge-fail" || (action === "confirm-fault" && ui.faultEdge) ? "Line failed" : "Fault injected",
      icon: icon("fault"),
      doneIcon: icon("check"),
      backgroundColor: "#2b2a2e",
      fillColor: "#e5484d",
      radius: 999,
      holdTime: 1000,
      resetAfter: 0,
      className: "hold-approve",
      onTap: () => notify("Press and hold to confirm. This fails a live grid asset."),
      // let the filled "done" state land before the dialog closes
      onHold: () =>
        setTimeout(() => {
          if (!hold.isConnected) return;
          hold.dataset.action = action;
          hold.click();
        }, 380),
    });
    $("#modal-root .hold-slot").replaceWith(hold);
  }
  $("#modal-root select, #modal-root .btn-approve, #modal-root .hold-button")?.focus();
}
function openFault(edge = false, id = null) {
  const list = edge
    ? state.edges
    : state.nodes.filter((n) => n.type !== "CONSUMER");
  const selectId =
    id ||
    (edge
      ? list[0]?.id
      : state.nodes.find((n) => n.id === "S4")?.id || list[0]?.id);
  ui.faultEdge = edge;
  dialog(
    edge ? "Fail transmission line" : "Fail substation",
    `<label class="form-field">${edge ? "Transmission line" : "Grid node"}<select id="fault-target">${list.map((n) => `<option value="${esc(n.id)}" ${n.id === selectId ? "selected" : ""}>${esc(n.id)}, ${edge ? `${esc(n.from)} ↔ ${esc(n.to)}, ${num(n.capacityMW)} MW` : esc(n.name)}${n.failed ? " (already failed)" : ""}</option>`).join("")}</select></label><p class="muted small">The backend will isolate this asset, recompute allocation, and queue a crew repair.</p>`,
  );
}
function openSpike() {
  dialog(
    "Regional demand spike",
    `<label class="form-field">From consumer area<select id="range-from">${state.consumers.map((n) => `<option value="${n.area}" ${n.area === (ui.from ?? state.consumers[0].area) ? "selected" : ""}>${n.area}, ${esc(n.name)}</option>`).join("")}</select></label><label class="form-field">Through consumer area<select id="range-to">${state.consumers.map((n) => `<option value="${n.area}" ${n.area === (ui.to ?? state.consumers.at(-1).area) ? "selected" : ""}>${n.area}, ${esc(n.name)}</option>`).join("")}</select></label><label class="form-field">Increase (%)<input id="range-percent" type="number" min="0" max="100" value="${ui.percent}"></label><p class="muted small">Range indices follow consumer CSV row order. Demand spikes persist until the grid is reset.</p>`,
    "confirm-spike",
    "Apply range spike",
  );
}
function inspectNode(id) {
  const n = state.nodes.find((n) => n.id === id);
  if (!n) return;
  const incident = state.edges.filter((e) => e.from === id || e.to === id),
    through = incident.reduce((a, e) => a + Math.abs(e.flowMW), 0) / 2,
    share = Math.min(100, (through / Math.max(1, state.summary.suppliedMW)) * 100),
    level = share >= 60 ? "high" : share >= 25 ? "medium" : "low",
    kind = n.type === "SOURCE" ? "Generation source" : n.type === "CONSUMER" ? "Consumer" : "Substation";
  const tags = n.failed
    ? '<span class="tag red"><i></i>Failed</span>'
    : `<span class="tag lime"><i></i>Needs confirmation</span>${share >= 25 ? '<span class="tag red">High impact</span>' : ""}`;
  dialog(
    n.failed ? `${esc(n.name)} is out of service` : `Fail ${esc(n.name)}`,
    `<p class="meta">${kind} ${esc(n.id)}, ${n.island < 0 ? "isolated" : `island ${n.island}`}, ${incident.length} line${incident.length === 1 ? "" : "s"} connected</p>
     <p>${n.type === "CONSUMER" ? `${num(n.suppliedMW)} of ${num(n.demandMW)} MW supplied. ${esc(statusLabel(n))}.` : n.type === "SOURCE" ? `${num(n.baseMW)} MW of generation capacity.` : n.failed ? "This substation is isolated. A crew repair is queued." : "Failing it isolates the node, reruns priority allocation and queues a crew repair."}</p>
     <div class="conf-head"><span>Power flowing through this node</span><span>${num(share, 0)}%, ${level}</span></div><div class="conf"><span style="width:${share}%"></span></div>
     <input type="hidden" id="inspect-id" value="${esc(id)}">`,
    n.failed ? "show-repairs" : "inspect-fail",
    n.failed ? "View repair queue" : "Inject fault",
    tags,
  );
}
function inspectEdge(id) {
  const e = state.edges.find((e) => e.id === id);
  if (!e) return;
  dialog(
    `Line ${esc(e.id)}`,
    `<p>${esc(e.from)} ↔ ${esc(e.to)}</p><p class="mono">${num(e.flowMW)} / ${num(e.capacityMW)} MW, ${num(e.utilizationPercent)}% utilization</p><p class="muted">${e.active ? "Active line" : e.failed ? "Failed line" : "Isolated by failed endpoint"}</p><input type="hidden" id="inspect-id" value="${esc(id)}">`,
    e.failed ? "show-repairs" : "inspect-edge-fail",
    e.failed ? "View repair queue" : "Fail this line",
  );
}
async function loadInspector() {
  try {
    const snapshot = await api("structures");
    if (ui.inspector) renderInspector(snapshot);
  } catch (e) {
    notify(e.message, true);
  }
}
function renderInspector(snapshot) {
  const focusedTab = document.activeElement?.dataset.inspector;
  const tab = ui.inspector;
  let content = "";
  if (tab === "Red-Black Tree") {
    const nodes = snapshot.rbTree.nodes,
      map = new Map(nodes.map((n) => [n.id, n])),
      coords = new Map();
    let index = 0,
      maxDepth = 1;
    function layout(id, depth) {
      if (!id) return;
      const n = map.get(id);
      layout(n.left, depth + 1);
      coords.set(id, [++index, depth]);
      maxDepth = Math.max(maxDepth, depth);
      layout(n.right, depth + 1);
    }
    layout(snapshot.rbTree.root, 0);
    const width = Math.max(600, nodes.length * 65),
      height = Math.max(250, maxDepth * 80 + 80);
    let lines = "",
      marks = "";
    for (const n of nodes) {
      const [x0, y0] = coords.get(n.id),
        x = (x0 * width) / (nodes.length + 1),
        y = 40 + y0 * 75;
      for (const child of [n.left, n.right])
        if (child) {
          const [a, b] = coords.get(child);
          lines += `<line x1="${x}" y1="${y}" x2="${(a * width) / (nodes.length + 1)}" y2="${40 + b * 75}"/>`;
        }
      marks += `<g><circle cx="${x}" cy="${y}" r="21" fill="${n.color === "RED" ? C.red : "#000"}" style="stroke:${n.color === "RED" ? C.red : C.text}"/><text class="on" style="fill:${n.color === "RED" ? "#000" : C.text}" x="${x}" y="${y + 4}" text-anchor="middle">${esc(n.id)}</text><text x="${x}" y="${y + 38}" text-anchor="middle">P${n.priority}, ${num(n.demandMW)} MW</text></g>`;
    }
    content = `<div style="overflow:auto"><svg class="structure-svg" style="min-width:${width}px" viewBox="0 0 ${width} ${height}" aria-label="Actual red black tree">${lines}${marks}</svg></div><p class="muted small">Allocation order: ${snapshot.sheddingOrder.map(esc).join(" → ")}</p><div class="notice">${esc(snapshot.complexity.rbTree)}. Lower-priority consumers receive residual supply after higher tiers.</div>`;
  } else if (tab === "Segment Tree") {
    content = `<div class="stats-grid"><div><span class="label">Baseline + spikes</span><h2 class="mono cyan">${num(snapshot.segmentTree.totalMW)} MW</h2></div><div><span class="label">Regional maximum</span><h2 class="mono">${num(snapshot.segmentTree.maxMW)} MW</h2></div></div><p class="muted small">Range sums are unprofiled demand with persistent spikes. The hourly profile is applied during recomputation.</p><div class="table-wrap"><table><thead><tr><th>Tree index</th><th>Area range</th><th>Sum MW</th><th>Max MW</th><th>Lazy ×</th></tr></thead><tbody>${snapshot.segmentTree.nodes.map((n) => `<tr><td>${n.index}</td><td>${n.left}–${n.right}</td><td>${num(n.sumMW)}</td><td>${num(n.maxMW)}</td><td>${num(n.lazy, 3)}</td></tr>`).join("")}</tbody></table></div><div class="notice">${esc(snapshot.complexity.segmentTree)}</div>`;
  } else if (tab === "Event Queue") {
    content = `<h3>Fibonacci heap, ${snapshot.eventQueue.size} pending event${snapshot.eventQueue.size === 1 ? "" : "s"}</h3><p class="muted small">Actual parent links, degrees and marks from the heap. Equal timestamps use insertion order.</p><div class="table-wrap"><table><thead><tr><th>ID / parent</th><th>Time (s)</th><th>Event</th><th>Degree</th><th>Mark</th></tr></thead><tbody>${snapshot.eventQueue.nodes.map((n) => `<tr><td class="mono">${n.id} / ${n.parent ?? "root"}</td><td>${num(n.time, 0)}</td><td>${esc(n.kind)}</td><td>${n.degree}</td><td>${n.marked ? "Yes" : "No"}</td></tr>`).join("")}</tbody></table></div><div class="notice">${esc(snapshot.complexity.eventQueue)}</div>${repairsView()}`;
  } else {
    content = `<h3>Graph / surviving adjacency list</h3><div class="scroll-list"><pre>${state.nodes
      .map(
        (n) =>
          `${esc(n.id)} → ${
            state.edges
              .filter((e) => e.active && (e.from === n.id || e.to === n.id))
              .map(
                (e) =>
                  `${esc(e.from === n.id ? e.to : e.from)} [${num(e.capacityMW)} MW]`,
              )
              .join(", ") || "∅"
          }, island ${n.island}`,
      )
      .join(
        "\n",
      )}</pre></div><div class="notice">${esc(snapshot.complexity.dsu)}</div><h4>Most affected consumers (skip list)</h4>${snapshot.overloaded.map((n) => `<div class="info-row"><span>${esc(n.id)}</span><span class="mono amber">${num(n.deficitMW)} MW deficit</span></div>`).join("") || '<p class="green">No unmet consumer demand.</p>'}`;
  }
  morph(
    $("#modal-root"),
    `<div class="drawer-overlay"><aside class="drawer" role="dialog" aria-modal="true" aria-label="Data Structure Inspector"><header><div><h3>Data Structure Inspector</h3><p class="small muted">Live snapshot from the C engine at ${esc(state.clock)}</p></div><button class="close" data-action="close-inspector" aria-label="Close inspector">${icon("close")}</button></header><div class="tabs">${["Red-Black Tree", "Segment Tree", "Event Queue", "Graph"].map((x) => `<button data-inspector="${x}" class="${x === tab ? "active" : ""}">${x}</button>`).join("")}</div><div class="panel-body">${content}</div></aside></div>`,
  );
  const target =
    focusedTab &&
    [...$("#modal-root").querySelectorAll("[data-inspector]")].find(
      (b) => b.dataset.inspector === focusedTab,
    );
  (target || $('#modal-root [data-action="close-inspector"]'))?.focus({
    preventScroll: true,
  });
}
function renderDrawer() {
  const tab = ui.drawer;
  const body =
    tab === "Timeline"
      ? `<div class="event-list">${eventRows() || '<p class="empty">No events yet.</p>'}</div>`
      : tab === "Repairs"
        ? repairsView()
        : `${demandChart()}<p class="small muted">Peak ${num(state.forecast.peakMW)} MW at ${esc(state.forecast.peakClock)}. Current regional spikes persist in this forecast.</p>`;
  const focused = document.activeElement?.dataset?.drawer;
  morph(
    $("#modal-root"),
    `<div class="drawer-overlay"><aside class="drawer" role="dialog" aria-modal="true" aria-label="Simulation detail"><header><div><h3>Simulation detail</h3><p class="small muted">Live from the C engine at ${esc(state.clock)}</p></div><button class="close" data-action="close-drawer" aria-label="Close">${icon("close")}</button></header><div class="tabs">${[["Timeline", "Event timeline"], ["Demand", "24-hour demand"], ["Repairs", "Repair queue"]].map(([k, t]) => `<button data-drawer="${k}" class="${k === tab ? "active" : ""}">${t}</button>`).join("")}</div><div class="panel-body">${body}</div></aside></div>`,
  );
  const target = focused && $(`#modal-root [data-drawer="${focused}"]`);
  (target || $('#modal-root [data-action="close-drawer"]'))?.focus({ preventScroll: true });
}
function download(name, text, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type })),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}
function downloadCsv(name, rows) {
  const text = rows
    .map((row) =>
      row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(","),
    )
    .join("\r\n");
  download(name, text, "text/csv");
}

document.addEventListener("click", async (e) => {
  if (ui.menu && !e.target.closest(".menu-root")) {
    ui.menu = null;
    render();
  }
  const button = e.target.closest("button,[data-node],[data-edge]");
  if (!button) return;
  if (button.dataset.menu) {
    ui.menu = ui.menu === button.dataset.menu ? null : button.dataset.menu;
    render();
    return;
  }
  if (button.closest(".menu")) {
    // picking an item closes the menu now, not at the next render
    ui.menu = null;
    button.closest(".menu").remove();
    document.querySelectorAll('[data-menu][aria-expanded="true"]').forEach((b) => b.setAttribute("aria-expanded", "false"));
  }
  if (button.dataset.drawer) {
    ui.inspector = null;
    ui.drawer = button.dataset.drawer;
    renderDrawer();
    return;
  }
  if (button.dataset.city) {
    if (button.dataset.city === "in") city?.zoom(1.18);
    else if (button.dataset.city === "out") city?.zoom(1 / 1.18);
    else city?.recenter();
    return;
  }
  if (button.dataset.page) {
    closeModal();
    ui.inspector = null;
    await navigate(button.dataset.page);
    return;
  }
  if (button.dataset.inspector) {
    ui.drawer = null;
    ui.menu = null;
    ui.inspector = button.dataset.inspector;
    await loadInspector();
    return;
  }
  if (button.dataset.node) {
    inspectNode(button.dataset.node);
    return;
  }
  if (button.dataset.edge) {
    inspectEdge(button.dataset.edge);
    return;
  }
  if (button.dataset.failId) {
    ui.page = "Simulator";
    render();
    await mutate("fail", {
      type: button.dataset.failType,
      id: button.dataset.failId,
    });
    return;
  }
  if (button.dataset.speed) {
    await mutate("play", {
      playing: state.playing,
      speed: Number(button.dataset.speed),
    });
    return;
  }
  if (button.dataset.tool) {
    const tool = button.dataset.tool;
    if (tool === "node" || tool === "edge") openFault(tool === "edge");
    else if (tool === "spike") openSpike();
    else {
      ui.drawer = "Repairs";
      render();
    }
    return;
  }
  const action = button.dataset.action;
  if (action === "play" || action === "pause")
    await mutate("play", { playing: action === "play" });
  else if (action === "step") await mutate("step");
  else if (action === "reset") await mutate("reset");
  else if (action === "demo") {
    ui.page = "Simulator";
    await mutate("demo");
  } else if (action === "sample") await mutate("setup", { dataset: "demo" });
  else if (action === "toggle-names") {
    ui.names = !ui.names;
    render();
  } else if (action === "close-modal" || action === "close-drawer") closeModal();
  else if (action === "close-inspector") {
    ui.inspector = null;
    closeModal();
  } else if (action === "confirm-fault")
    await mutate("fail", {
      type: ui.faultEdge ? "edge" : "node",
      id: $("#fault-target").value,
    });
  else if (action === "inspect-fail" || action === "inspect-edge-fail")
    await mutate("fail", {
      type: action === "inspect-fail" ? "node" : "edge",
      id: $("#inspect-id").value,
    });
  else if (action === "show-repairs") {
    closeModal();
    ui.page = "Simulator";
    ui.drawer = "Repairs";
    render();
  } else if (action === "confirm-spike") {
    // remember the range so the next spike dialog opens on it
    ui.from = Number($("#range-from").value);
    ui.to = Number($("#range-to").value);
    ui.percent = Number($("#range-percent").value);
    await mutate("spike", { fromArea: ui.from, toArea: ui.to, percent: ui.percent });
  }
  else if (action === "vulnerabilities") await loadVulnerabilities();
  else if (action === "contingencies") await loadContingencies();
  else if (action === "benchmark") {
    if (ui.benchBusy) return;
    ui.benchBusy = true;
    render();
    try {
      ui.benchmark = await api("benchmark");
    } catch (error) {
      notify(error.message, true);
    } finally {
      ui.benchBusy = false;
      render();
    }
  } else if (action === "download-benchmark" && ui.benchmark)
    download("gridguard-benchmark.json", JSON.stringify(ui.benchmark, null, 2));
  else if (action === "load-dataset") {
    ui.from = ui.to = null;
    await mutate("setup", { dataset: $("#dataset-select").value });
  } else if (action === "import") {
    if (ui.nodesFile && ui.edgesFile)
      try {
        const [nodesCsv, edgesCsv] = await Promise.all([
          ui.nodesFile.text(),
          ui.edgesFile.text(),
        ]);
        ui.from = ui.to = null;
        await mutate("import", { nodesCsv, edgesCsv });
      } catch (error) {
        notify(error.message, true);
      }
  } else if (action === "report") {
    try {
      download(
        "gridguard-report.json",
        JSON.stringify(await api("report"), null, 2),
      );
    } catch (error) {
      notify(error.message, true);
    }
  } else if (action === "events-csv")
    downloadCsv("gridguard-events.csv", [
      ["time", "clock", "kind", "message"],
      ...state.events.map((x) => [x.time, x.clock, x.kind, x.message]),
    ]);
  else if (action === "status-csv")
    downloadCsv("gridguard-consumers.csv", [
      ["id", "name", "demandMW", "suppliedMW", "priority", "status"],
      ...state.consumers.map((x) => [
        x.id,
        x.name,
        x.demandMW,
        x.suppliedMW,
        x.priority,
        x.status,
      ]),
    ]);
  else if (action === "retry") await refresh();
});
document.addEventListener("change", async (e) => {
  const x = e.target;
  if (x.id === "vulnerability-toggle") {
    ui.vulnerable = x.checked;
    if (ui.vulnerable && !ui.vulnerability) await loadVulnerabilities();
    else render();
  }
  if (x.id === "cascade-toggle")
    await mutate("cascade", {
      enabled: x.checked,
      thresholdPercent: state.summary.cascadeThresholdPercent,
    });
  if (x.id === "nodes-upload") {
    ui.nodesFile = x.files[0] || null;
    render();
  }
  if (x.id === "edges-upload") {
    ui.edgesFile = x.files[0] || null;
    render();
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    ui.inspector = null;
    if (ui.menu) {
      ui.menu = null;
      render();
    }
    closeModal();
  }
  if (
    (e.key === "Enter" || e.key === " ") &&
    e.target.matches("[data-node],[data-edge]")
  ) {
    e.preventDefault();
    e.target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  }
  if (e.key === "Tab" && $("#modal-root [role=dialog]")) {
    const list = [
      ...$("#modal-root").querySelectorAll(
        'button,select,input,[tabindex="0"]',
      ),
    ].filter((x) => !x.disabled);
    if (e.shiftKey && document.activeElement === list[0]) {
      e.preventDefault();
      list.at(-1)?.focus();
    } else if (!e.shiftKey && document.activeElement === list.at(-1)) {
      e.preventDefault();
      list[0]?.focus();
    }
  }
});
async function refresh() {
  if (polling || ui.busy || ui.benchBusy) return;
  polling = true;
  try {
    const next = await api("grid");
    const changed =
      !state ||
      next.time !== state.time ||
      next.revision !== state.revision ||
      next.playing !== state.playing ||
      next.speed !== state.speed ||
      !connected;
    const structuresChanged = state && next.revision !== state.revision;
    state = next;
    connected = true;
    recordHistory();
    if (changed) render();
    if (structuresChanged) {
      ui.vulnerability = null;
      ui.contingency = null;
      detailVersion++;
      if (ui.inspector) await loadInspector();
      if (ui.page === "Vulnerability Report" || ui.vulnerable)
        await loadVulnerabilities();
    }
  } catch (error) {
    connected = false;
    if (state) render();
    else
      $("#app").innerHTML =
        '<div class="initial"><div><h2>GridGuard backend unavailable</h2><p>Start the C server from the project root, then reconnect.</p><button data-action="retry">Reconnect</button></div></div>';
  } finally {
    polling = false;
  }
}
await refresh();
if (state && ui.page === "Vulnerability Report") await loadVulnerabilities();
setInterval(refresh, 1000);
