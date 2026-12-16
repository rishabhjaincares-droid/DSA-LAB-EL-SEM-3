// Rendering, interaction and HTTP only. All simulation state is owned by C.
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
const ui = {
  page: "Simulator",
  bottom: "Demand",
  inspector: null,
  vulnerable: false,
  selected: null,
  from: null,
  to: null,
  percent: 20,
  busy: false,
  benchmark: null,
  benchBusy: false,
  vulnerability: null,
  contingency: null,
  view3d: false,
  modal: null,
  nodesFile: null,
  edgesFile: null,
};
let state = null,
  connected = false,
  toastTimer,
  polling = false,
  detailVersion = 0,
  scene3dFrame = 0,
  scene3dCamera = { yaw: -0.62, pitch: 0.72, zoom: 1.18 };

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
};
const C = {
  ink: "#000000",
  text: "#ececec",
  dead: "#3d3d3d",
  muted: "#9a9a9a",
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
    state = next;
    connected = true;
    ui.vulnerability = null;
    detailVersion++;
    closeModal();
    render();
    if (ui.inspector) await loadInspector();
  } catch (error) {
    notify(error.message, true);
  } finally {
    ui.busy = false;
    renderHeader();
  }
}
function renderHeader() {
  if (!state || !$("#topbar")) return;
  $("#topbar").innerHTML =
    `<div class="brand"><div class="brand-mark">${logo()}</div><div><h1>GridGuard</h1><p>Grid failure and load-shedding simulator</p></div></div>
    <div class="clock"><div class="label">Simulation clock</div><strong class="mono">${esc(state.clock)}</strong><small>SIM</small></div>
    <div class="transport"><button data-action="play" class="${state.playing ? "" : "active"}" title="Play simulation" aria-label="Play simulation" ${ui.busy ? "disabled" : ""}>${icon("play")}</button><button data-action="step" title="Process next event" aria-label="Step simulation" ${ui.busy ? "disabled" : ""}>${icon("step")}</button><button data-action="pause" class="${state.playing ? "active" : ""}" title="Pause simulation" aria-label="Pause simulation">${icon("pause")}</button></div>
    <div class="speed-wrap"><div class="label">Speed</div><div class="speed">${[1, 2, 5].map((x) => `<button data-speed="${x}" aria-pressed="${state.speed === x}" class="${state.speed === x ? "active" : ""}">${x}x</button>`).join("")}</div></div>
    <button class="reset-button" data-action="reset">${icon("reset")} &nbsp; Reset</button>
    <div class="scenario-control"><div class="label">Scenario</div><div style="margin-top:6px">${esc(state.scenario)}</div></div>
    <div class="session ${!connected || state.summary.shedMW > 0 ? "warning" : ""}"><i class="dot"></i>${connected ? esc(state.health) : "Backend disconnected"}</div>`;
}
function shell() {
  return `<header class="topbar" id="topbar"></header><nav class="nav" aria-label="Workspaces">${["Simulator", "Vulnerability Report", "Benchmark", "Grid Setup", "Comparison", "System states"].map((p) => `<button data-page="${p}" class="${ui.page === p ? "active" : ""}" aria-current="${ui.page === p ? "page" : "false"}">${p[0] + p.slice(1).toLowerCase()}</button>`).join("")}<div class="nav-actions"><button class="primary" data-action="demo">${icon("play")} &nbsp; Demo mode</button><button data-action="report">${icon("download")} &nbsp; Download report</button></div></nav><main class="workspace" id="workspace"></main>`;
}
function render() {
  if (!state) return;
  const active = document.activeElement,
    focusId = active?.id,
    selection = active?.selectionStart;
  if (!$("#workspace")) $("#app").innerHTML = shell();
  document.querySelectorAll("[data-page]").forEach((b) => {
    b.classList.toggle("active", b.dataset.page === ui.page);
    b.setAttribute(
      "aria-current",
      b.dataset.page === ui.page ? "page" : "false",
    );
  });
  renderHeader();
  const page =
    ui.page === "Simulator"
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
  $("#workspace").innerHTML =
    (!connected
      ? '<div class="error-banner">Connection lost. Showing the last backend snapshot. <button data-action="retry">Reconnect</button></div>'
      : "") +
    page +
    footer();
  cancelAnimationFrame(scene3dFrame);
  drawLargeMaps();
  draw3dMaps();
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
function footer() {
  return `<footer class="footer"><span><strong>GridGuard</strong>, ${esc(datasetName())} with ${num(state.summary.nodes, 0)} nodes and ${num(state.summary.edges, 0)} lines</span><span>${num(state.summary.sourceMW)} MW generation, ${num(state.summary.demandMW)} MW demand, last recompute ${num(state.summary.recomputeMs, 2)} ms</span></footer>`;
}
function heading(title, text, extra = "") {
  return `<div class="page-heading"><div><h2>${title}</h2><p>${text}</p></div>${extra || `<div class="meta">${esc(datasetName())}, ${esc(state.scenario).toLowerCase()} scenario<br>Snapshot at ${esc(state.clock)}</div>`}</div>`;
}
function dashboard() {
  const options = state.consumers
    .map(
      (n) =>
        `<option value="${n.area}" ${n.area === (ui.from ?? state.consumers.at(-1)?.area) ? "selected" : ""}>${esc(n.name)}</option>`,
    )
    .join("");
  return `<div class="dashboard"><aside class="panel tools"><h3>Simulation tools</h3><p>Break part of the grid and watch where power goes.</p>
    ${[
      ["fault", "Fail substation", "Take a node out of service", "node", "danger"],
      ["line", "Fail line", "Cut one transmission line", "edge", ""],
      ["spike", "Demand spike", "Raise demand across areas", "spike", ""],
      ["repair", "Repair queue", "See what the crew fixes next", "repair", ""],
    ]
      .map(
        ([i, title, sub, action, c]) =>
          `<button class="tool ${c}" data-tool="${action}">${icon(i)}<span><strong>${title}</strong><small>${sub}</small></span></button>`,
      )
      .join("")}
    <div class="tool-group"><label class="label" for="spike-from">Spike one area</label><select id="spike-from">${options}</select><div class="range-label"><span>Increase demand</span><strong class="cyan mono" id="spike-value">+${ui.percent}%</strong></div><input aria-label="Demand increase percentage" id="spike-percent" type="range" min="0" max="100" value="${ui.percent}"><button class="primary" data-action="spike" style="width:100%;margin-top:10px">Apply demand spike</button></div>
    <div class="tool-group"><div class="label">Shedding priority</div><div class="priorities"><span><b class="priority">1</b>Hospital</span><span><b class="priority amber">2</b>Industrial</span><span><b class="priority muted">3</b>Residential</span></div></div>
    <div class="tool-group"><label class="toggle-label">Cascade protection <input id="cascade-toggle" type="checkbox" ${state.summary.cascadeEnabled ? "checked" : ""}></label><p class="muted small">Trips lines at ${num(state.summary.cascadeThresholdPercent, 0)}% utilization and queues repairs.</p></div></aside>
    <section class="panel map-panel"><div class="panel-head"><div><div class="map-title"><h3>Network topology</h3>${chip(state.summary.shedMW > 0 ? "Supply disrupted" : "Stable grid", state.summary.shedMW > 0 ? "warning" : "")}</div><p>Live power flow on the ${esc(datasetName())}</p></div><div class="map-view-controls"><button data-action="toggle-3d" class="${ui.view3d ? "active" : ""}" ${state.nodes.length > 100 ? "disabled title=\"3D is limited to 100 nodes\"" : ""}>${ui.view3d ? "2D map" : "3D city scene"}</button><label class="toggle-label">Show vulnerabilities <input id="vulnerability-toggle" type="checkbox" ${ui.vulnerable ? "checked" : ""}></label></div></div>${networkMap()}<div class="map-legend"><span><i class="dot green"></i>Powered</span><span><i class="dot amber"></i>Limited</span><span><i class="dot red"></i>Disconnected</span><span><i class="line-key"></i>Carrying power</span><span><i class="line-key steel"></i>Rerouted</span><span class="count">${state.summary.nodes} nodes, ${state.summary.edges} lines</span></div></section>
    ${supplyPanel()}</div>${lowerPanel()}<section class="panel inspector-bar"><button data-inspector="Red-Black Tree">Data structure inspector</button>${["Red-Black Tree", "Segment Tree", "Event Queue", "Graph"].map((x) => `<button data-inspector="${x}">${x}</button>`).join("")}<span class="right">Inspect the simulation engine</span></section>`;
}
function supplyPanel() {
  const s = state.summary;
  return `<aside class="panel supply"><h3>Supply</h3><div class="label">${s.shedMW > 0 ? "Priority-based load shedding" : "Capacity & distribution"}</div><div class="supply-stats"><div><div class="label">Generation capacity</div><strong class="mono">${num(s.sourceMW)}<small>MW</small></strong></div><div><div class="label">Demand</div><strong class="mono">${num(s.demandMW)}<small>MW</small></strong></div></div><div class="meter"><span style="width:${s.generationUsePercent}%"></span></div><div class="meter-notes mono"><span class="${s.shedMW > 0 ? "amber" : "green"}">${num(s.suppliedMW)} MW served</span><span class="${s.shedMW > 0 ? "red" : "muted"}">${num(s.shedMW > 0 ? s.shedMW : s.reserveMW)} MW ${s.shedMW > 0 ? "unmet" : "reserve"}</span></div><div class="consumer-header"><span>Consumers, highest priority first</span><span>MW</span></div><div class="consumer-list">${state.consumers.map((n) => `<div class="consumer-row"><span class="priority">${n.priority}</span><div><p class="consumer-name">${esc(n.name)}</p>${chip(statusLabel(n), n.status)}</div><span class="mw mono">${num(n.suppliedMW)}<br><span class="muted">/ ${num(n.demandMW)} MW</span></span></div>`).join("")}</div></aside>`;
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
  if (!mini && !before && ui.view3d && nodes.length <= 100)
    return `<div class="map map-3d"><canvas data-network-3d aria-label="Interactive physical 3D grid scene. Drag to rotate; click a building to inspect it."></canvas><div class="scene-hud"><span>Physical grid</span><b>${num(state.summary.suppliedMW)} / ${num(state.summary.demandMW)} MW</b><small>${state.summary.failed ? `${state.summary.failed} asset${state.summary.failed > 1 ? "s" : ""} offline` : "All assets online"}</small></div><div class="scene-hint">Drag to rotate, scroll to zoom, click a building to inspect it</div></div>`;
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
function draw3dMaps() {
  document.querySelectorAll("canvas[data-network-3d]").forEach((canvas) => {
    const box = canvas.getBoundingClientRect(), scale = devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(box.width * scale));
    canvas.height = Math.max(1, Math.floor(box.height * scale));
    const ctx = canvas.getContext("2d"), pos = positions(state.nodes);
    let dragging = false, moved = false, last = null, points = [];
    const color = (n) => n.failed || n.status === "DISCONNECTED" ? C.red : n.status === "LIMITED" ? C.amber : C.green;
    const project = (n) => {
      const p = pos.get(n.id) || [390, 235];
      let x = (p[0] - 390) * 1.12, y = (p[1] - 235) * 1.12;
      let z = n.type === "SOURCE" ? 46 : n.type === "JUNCTION" ? 10 + (n.island % 3) * 10 : -25;
      const cy = Math.cos(scene3dCamera.yaw), sy = Math.sin(scene3dCamera.yaw);
      const x1 = x * cy - z * sy, z1 = x * sy + z * cy;
      const cp = Math.cos(scene3dCamera.pitch), sp = Math.sin(scene3dCamera.pitch);
      const y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
      const factor = (560 / (760 + z2)) * scene3dCamera.zoom;
      return { x: box.width / 2 + x1 * factor, y: box.height / 2 + y1 * factor, z: z2, factor };
    };
    const polygon = (pts, fill, stroke = "rgba(255,255,255,.22)") => { ctx.beginPath(); pts.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y)); ctx.closePath(); ctx.fillStyle=fill; ctx.fill(); ctx.strokeStyle=stroke; ctx.lineWidth=1; ctx.stroke(); };
    const building = (n, p, now) => {
      const s = Math.max(.72, p.factor) * 1.28, w = 25*s, h = 23*s, c = color(n), failed = n.failed || n.status === "DISCONNECTED";
      ctx.save(); ctx.translate(p.x,p.y);
      const base = failed ? "#2a1211" : "#1f1f1f";
      if (n.type === "JUNCTION") {
        ctx.strokeStyle = failed ? C.red : "#8a8a8a"; ctx.lineWidth=2*s;
        ctx.beginPath(); ctx.moveTo(-w*.55,6*s); ctx.lineTo(0,-h*1.45); ctx.lineTo(w*.55,6*s); ctx.moveTo(-w*.38,-h*.68);ctx.lineTo(w*.38,-h*.68);ctx.moveTo(-w*.55,6*s);ctx.lineTo(w*.55,6*s);ctx.stroke();
        ctx.fillStyle=c; ctx.beginPath();ctx.arc(0,-h*1.45,3*s,0,Math.PI*2);ctx.fill();
      } else if (n.type === "SOURCE") {
        polygon([[-w,-h*.1],[w,-h*.1],[w,h*.6],[-w,h*.6]], base); polygon([[-w,-h*.1],[0,-h*.72],[w,-h*.1]], "#333");
        for (const x of [-w*.48,w*.38]) { ctx.fillStyle="#4a4a4a";ctx.fillRect(x,-h*1.05,7*s,h*.95);ctx.fillStyle="rgba(255,255,255,.12)";ctx.beginPath();ctx.arc(x+3*s,-h*1.16-(now/3500%1)*7*s,6*s,0,Math.PI*2);ctx.fill(); }
        ctx.fillStyle=C.amber;ctx.font=`${17*s}px sans-serif`;ctx.textAlign="center";ctx.fillText("⚡",0,h*.32);
      } else if (/hospital/i.test(n.name) || n.id.startsWith("H")) {
        polygon([[-w,-h],[w,-h],[w,h*.6],[-w,h*.6]], failed ? "#2a1211" : "#d9d9d9", "#8a8a8a"); polygon([[-w,-h],[0,-h*1.42],[w,-h]], failed ? "#4a1c1a" : "#ececec");
        ctx.fillStyle=C.red;ctx.fillRect(-3*s,-h*.77,6*s,17*s);ctx.fillRect(-8*s,-h*.25,16*s,6*s);
      } else if (/industrial/i.test(n.name) || n.id.startsWith("I")) {
        polygon([[-w,-h*.2],[w,-h*.2],[w,h*.6],[-w,h*.6]], base); polygon([[-w,-h*.2],[-w*.25,-h*.8],[0,-h*.2],[w*.25,-h*.8],[w,-h*.2]], "#333");
        ctx.fillStyle=failed ? C.red : C.amber; for(let x=-w*.65;x<w*.7;x+=w*.5) ctx.fillRect(x,h*.05,w*.22,h*.18);
      } else {
        polygon([[-w*.78,-h*.45],[w*.78,-h*.45],[w*.78,h*.6],[-w*.78,h*.6]], base); polygon([[-w,-h*.45],[0,-h*1.05],[w,-h*.45]], failed ? "#4a1c1a" : "#3a3a3a");
        ctx.fillStyle=failed ? "#2a1211" : C.amber;ctx.fillRect(-w*.23,h*.02,w*.28,h*.58);
      }
      if (failed) { ctx.strokeStyle=C.red;ctx.lineWidth=2*s;ctx.beginPath();ctx.moveTo(-w,-h*1.25);ctx.lineTo(w,h*.72);ctx.moveTo(w,-h*1.25);ctx.lineTo(-w,h*.72);ctx.stroke(); }
      ctx.fillStyle=C.text;ctx.font=`${Math.max(10,11*s)}px Bahnschrift, sans-serif`;ctx.textAlign="center";ctx.textBaseline="alphabetic";ctx.fillText(n.type === "CONSUMER" ? n.name : n.id,0,h*.6+12*s);
      ctx.restore();
    };
    const render = (now) => {
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, box.width, box.height);
      const horizon = box.height * .56;
      const sky = ctx.createLinearGradient(0,0,0,box.height);sky.addColorStop(0,"#000");sky.addColorStop(.55,"#0d0d0d");sky.addColorStop(.551,"#080808");sky.addColorStop(1,"#000");ctx.fillStyle=sky;ctx.fillRect(0,0,box.width,box.height);
      ctx.strokeStyle = "rgba(255,255,255,.06)"; ctx.lineWidth = 1;
      for (let i = -12; i <= 12; i++) { ctx.beginPath();ctx.moveTo(box.width/2+i*42, horizon);ctx.lineTo(box.width/2+i*110,box.height);ctx.stroke();ctx.beginPath();ctx.moveTo(0,horizon+i*17);ctx.lineTo(box.width,horizon+i*17);ctx.stroke(); }
      const projected = new Map(state.nodes.map((n) => [n.id, project(n)]));
      for (const e of state.edges) {
        const a = projected.get(e.from), b = projected.get(e.to); if (!a || !b) continue;
        const active = e.active, flow = Math.abs(e.flowMW) > 0.000001;
        ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(a.x,a.y+5);ctx.lineTo(b.x,b.y+5);ctx.stroke();
        ctx.strokeStyle = !active ? "rgba(240,82,77,.7)" : flow ? "rgba(236,236,236,.85)" : "rgba(90,90,90,.7)";
        ctx.lineWidth = !active ? 1.4 : 1 + Math.min(3, Math.abs(e.flowMW) / Math.max(1, e.capacityMW) * 3);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        if (active && flow) {
          const t = ((now / 1350 + e.capacityMW * .017) % 1 + 1) % 1;
          const px = a.x + (b.x - a.x) * t, py = a.y + (b.y - a.y) * t;
          const glow=ctx.createRadialGradient(px,py,0,px,py,8);glow.addColorStop(0,"#ffffff");glow.addColorStop(.3,"rgba(255,255,255,.6)");glow.addColorStop(1,"rgba(255,255,255,0)");ctx.fillStyle=glow;ctx.beginPath();ctx.arc(px,py,8,0,Math.PI*2);ctx.fill();
        }
      }
      points = state.nodes.map((n) => ({ n, p: projected.get(n.id) })).sort((a,b) => a.p.z - b.p.z);
      for (const { n, p } of points) building(n,p,now);
      const repair = state.repairs.find((r)=>r.status==="IN_PROGRESS");
      if (repair) { const n=state.nodes.find((x)=>x.id===repair.id); const p=n&&project(n); if(p){ctx.fillStyle=C.amber;ctx.fillRect(p.x+18*p.factor,p.y+5*p.factor,13,7);ctx.fillStyle="#182634";ctx.fillRect(p.x+21*p.factor,p.y+8*p.factor,6,3);ctx.fillText("Repair",p.x+25*p.factor,p.y+24*p.factor);} }
      scene3dFrame = requestAnimationFrame(render);
    };
    canvas.addEventListener("pointerdown", (e) => { dragging = true; moved = false; last = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener("pointermove", (e) => { if (!dragging) return; const dx = e.clientX-last[0], dy = e.clientY-last[1]; if (Math.abs(dx)+Math.abs(dy)>2) moved=true; scene3dCamera.yaw += dx*.008; scene3dCamera.pitch = Math.max(-.2, Math.min(1.25, scene3dCamera.pitch + dy*.006)); last=[e.clientX,e.clientY]; });
    canvas.addEventListener("pointerup", (e) => { dragging = false; if (moved) return; const r = canvas.getBoundingClientRect(), x=e.clientX-r.left, y=e.clientY-r.top; const hit = points.slice().reverse().find(({p}) => Math.hypot(p.x-x,p.y-y) < 22*p.factor); if (hit) inspectNode(hit.n.id); });
    canvas.addEventListener("wheel", (e) => { e.preventDefault(); scene3dCamera.zoom = Math.max(.7, Math.min(1.55, scene3dCamera.zoom - e.deltaY*.001)); }, { passive:false });
    scene3dFrame = requestAnimationFrame(render);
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
  return `<svg class="chart" viewBox="0 0 900 120" role="img" aria-label="Backend 24-hour demand forecast in MW">${[0, 0.5, 1].map((t) => `<line class="gridline" x1="40" x2="860" y1="${91 - t * 75}" y2="${91 - t * 75}"/><text x="2" y="${95 - t * 75}">${num(max * t, 0)}</text>`).join("")}<path d="${path}" fill="none" stroke="#ececec" stroke-width="1.75"/>${points
    .filter((_, i) => i % 6 === 0)
    .map(
      (p) =>
        `<text x="${40 + ((p.time - start) / (end - start)) * 820}" y="113" text-anchor="middle">${esc(p.clock.slice(0, 5))}</text>`,
    )
    .join("")}</svg>`;
}
function lowerPanel() {
  return `<section class="panel lower"><div class="tabs" role="tablist" aria-label="Simulation detail">${[
    ["Timeline", "Event timeline"],
    ["Demand", "24-hour demand"],
    ["Repairs", "Repair queue"],
  ]
    .map(
      ([key, title]) =>
        `<button role="tab" aria-selected="${ui.bottom === key}" class="${ui.bottom === key ? "active" : ""}" data-bottom="${key}">${title}</button>`,
    )
    .join(
      "",
    )}<span class="right">${ui.bottom === "Demand" ? "Modelled from the hourly profile" : "Newest first"}</span></div><div class="timeline-body"><div class="event-list">${ui.bottom === "Timeline" ? eventRows() : ui.bottom === "Repairs" ? repairsView() : demandChart()}</div><div class="repair-preview">${ui.bottom === "Demand" ? `<div class="label">Forecast peak</div><p class="mono" style="font-size:23px">${num(state.forecast.peakMW)} MW</p><span class="small muted">at ${esc(state.forecast.peakClock)}, demand only</span><p class="small muted">Current regional spikes persist in this forecast.</p>` : `<div class="label">Repair queue</div>${repairsView()}`}</div></div></section>`;
}
function vulnerabilityPage() {
  const v = ui.vulnerability;
  return (
    heading(
      "Vulnerability Report",
      "Identify weak points before they become outages.",
    ) +
    `<div class="stats-grid"><section class="panel stat-card danger-card"><div class="muted">Critical nodes</div><strong class="mono red">${v ? num(v.nodes.length, 0) : "—"}</strong><p>Articulation points in the surviving grid.</p></section><section class="panel stat-card warning-card"><div class="muted">Single-point-of-failure lines</div><strong class="mono amber">${v ? num(v.bridges.length, 0) : "—"}</strong><p>Bridges with no alternate connection.</p></section><section class="panel stat-card"><div class="muted">Grid resilience score</div><strong class="cyan">Unavailable</strong><p>No scoring model is defined in the project brief.</p></section></div><div class="two-column"><section class="panel"><div class="panel-head"><div><h3>Vulnerable assets</h3><p>Select an asset to inspect its exposure</p></div><button class="primary" data-action="vulnerabilities">Refresh analysis</button></div>${v ? `<div class="table-wrap"><table><thead><tr><th>Node / Line</th><th>Type</th><th>Areas losing source connectivity</th><th>Demand exposed</th><th></th></tr></thead><tbody>${[...v.nodes.map((n) => ({ ...n, type: "node" })), ...v.bridges.map((n) => ({ ...n, type: "edge" }))].map((n) => `<tr><td class="mono">${esc(n.id)}</td><td>${n.type === "node" ? "Articulation" : "Bridge"}</td><td>${n.areasAffected.map((id) => esc(state.nodes.find((c) => c.id === id)?.name || id)).join(", ") || "No new source loss"}</td><td class="mono">${num(n.affectedMW)} MW</td><td><button data-fail-id="${esc(n.id)}" data-fail-type="${n.type}" class="${n.affectedMW > 0 ? "danger" : ""}">Simulate failure</button></td></tr>`).join("")}</tbody></table></div><p class="panel-note">${esc(v.basis)}</p>` : '<div class="loading-line"><span class="spinner"></span> Computing articulation points and bridges…</div>'}</section><section class="panel"><div class="panel-head"><div><h3>Network exposure</h3><p>Connectivity analysis, current surviving topology</p></div></div><div class="mini-map">${networkMap(true)}</div><div class="panel-body"><div class="selected-info"><h4>What “affected” means</h4><p class="muted small">A consumer currently connected to a source would lose every source path if this asset failed. This is a connectivity report; capacity shortages are measured by the failure simulation.</p></div></div></section></div>`
    + contingencyPanel()
  );
}
function contingencyPanel() {
  const c = ui.contingency;
  return `<section class="panel" style="margin-top:18px"><div class="panel-head"><div><h3>N−1 contingency ranking</h3><p>Priority-tiered Dinic flow rerun independently for each candidate.</p></div><button class="primary" data-action="contingencies">Run N−1 analysis</button></div>${c ? `<p class="panel-note">${esc(c.basis)}, ${esc(c.scope)}</p><div class="table-wrap"><table><thead><tr><th>Rank</th><th>Asset</th><th>Type</th><th>Supply after failure</th><th>Lost supply</th></tr></thead><tbody>${c.ranked.slice(0,20).map((r,i) => `<tr><td>${i+1}</td><td class="mono">${esc(r.id)}</td><td>${esc(r.type)}</td><td class="mono">${num(r.suppliedMW)} MW</td><td class="mono ${r.lostMW ? "red" : "green"}">${num(r.lostMW)} MW</td></tr>`).join("")}</tbody></table></div>` : '<p class="muted">Runs real max-flow recomputations; benchmark-sized grids use a documented bounded candidate scope.</p>'}</section>`;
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
    `<div class="notice">Coverage measures supplied MW relative to demand. Compare the last captured pre-event snapshot with the current allocation.</div><div class="equal-columns"><section class="panel"><div class="panel-head"><div><h3>Before the event</h3><p>Snapshot captured before the most recent fault or spike</p></div>${chip(`${num(b.coveragePercent)}% MW served`, "info")}</div><div class="panel-body"><table><thead><tr><th>Consumer</th><th>Supplied / demanded</th><th>Status</th></tr></thead><tbody>${b.consumers.map((n) => `<tr><td>${esc(state.nodes.find((x) => x.id === n.id)?.name || n.id)}</td><td class="mono">${num(n.suppliedMW)} / ${num(n.demandMW)} MW</td><td>${chip(n.status, n.status)}</td></tr>`).join("")}</tbody></table></div></section><section class="panel"><div class="panel-head"><div><h3>Current priority allocation</h3><p>Dinic max-flow on the surviving graph</p></div>${chip(`${num(s.coveragePercent)}% MW served`, s.shedMW > 0 ? "warning" : "")}</div><div class="mini-map">${networkMap(true)}</div><div class="panel-body">${state.consumers.map((n) => `<div class="info-row"><span>${esc(n.name)}</span><span class="mono ${n.status === "RESTORED" ? "green" : n.status === "LIMITED" ? "amber" : "red"}">${num(n.suppliedMW)} / ${num(n.demandMW)} MW</span></div>`).join("")}</div></section></div><section class="panel comparison-summary"><div><span class="muted">MW coverage</span><strong class="mono">${num(b.coveragePercent)}% <span class="muted">→</span> <span class="cyan">${num(s.coveragePercent)}%</span></strong><p>Supplied / demanded MW</p></div><div><span class="muted">Demand served</span><strong class="mono">${num(b.suppliedMW)} <span class="muted">→</span> <span class="cyan">${num(s.suppliedMW)}</span></strong><p>MW from backend snapshots</p></div><div><span class="muted">Unmet demand</span><strong class="mono amber">${num(s.shedMW)} MW</strong><p>Priority allocation preserves higher tiers</p></div><div><span class="muted">Surviving islands</span><strong class="mono">${s.islands}</strong><p>DSU rebuilt after graph changes</p></div></section>`
  );
}
function systemPage() {
  const disconnected = state.consumers.find((n) => n.status === "DISCONNECTED");
  return (
    heading(
      "System states & demo",
      "Run a guided failure sequence and export the actual simulation state.",
    ) +
    `<div class="state-grid"><section class="panel state-card"><span class="label">Dataset</span><div class="state-icon">${icon("upload")}</div><h3>${esc(state.dataset)} loaded</h3><p>${state.summary.nodes} nodes and ${state.summary.edges} links from backend CSV validation.</p><button class="primary" data-action="sample">Load sample grid</button></section><section class="panel state-card"><span class="label">Recomputation</span><div class="state-icon">${icon("spike")}</div><h3>${num(state.summary.recomputeMs, 2)} ms</h3><p>Last measured demand, DSU, residual flow, RB tree and overload ranking recomputation.</p>${chip("Backend measurement", "info")}</section><section class="panel state-card"><span class="label">Connectivity</span><div class="state-icon ${disconnected ? "red" : "green"}">${icon(disconnected ? "warning" : "check")}</div><h3>${disconnected ? "No supply to consumer" : "Consumers supplied"}</h3><p>${disconnected ? `${esc(disconnected.name)}, ${num(disconnected.suppliedMW)} / ${num(disconnected.demandMW)} MW` : `${num(state.summary.suppliedMW)} / ${num(state.summary.demandMW)} MW served`}</p><button data-page="Vulnerability Report">Inspect vulnerability report</button></section></div><div class="two-column"><section class="panel"><div class="panel-head"><div><h3>Scripted failure sequence</h3><p>Normal → S4 failure → demand spike → crew restoration</p></div><button class="primary" data-action="demo">${icon("play")} &nbsp; Run demo</button></div><div class="panel-body"><div class="sequence">${[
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
      )}</div><p class="muted small">The C event queue owns every transition. Play, pause and step work throughout the sequence.</p><div class="notice">${esc(state.events.at(-1)?.message || "")}</div></div></section><section class="panel"><div class="panel-head"><div><h3>Download report</h3><p>Current snapshot at ${esc(state.clock)}</p></div>${chip("Ready")}</div><div class="panel-body export-links"><button data-action="events-csv">${icon("download")} &nbsp; Event timeline<small>CSV, timestamped backend log</small></button><button data-action="status-csv">${icon("download")} &nbsp; Consumer status<small>CSV, supply, demand, priority and status</small></button><button class="primary" data-action="report">${icon("download")} &nbsp; Full incident report<small>JSON, topology, events, forecast and current state</small></button></div></section></div>`
  );
}

async function loadVulnerabilities() {
  const version = detailVersion;
  try {
    const v = await api("vulnerabilities");
    if (version !== detailVersion) return;
    ui.vulnerability = v;
    if (ui.page === "Vulnerability Report" || ui.vulnerable) render();
  } catch (e) {
    notify(e.message, true);
  }
}
async function loadContingencies() {
  try {
    ui.contingency = await api("contingencies");
    render();
  } catch (e) {
    notify(e.message, true);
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
  $("#modal-root").innerHTML = "";
}
function dialog(title, body, action = "confirm-fault", label = "Inject fault") {
  ui.modal = action;
  $("#modal-root").innerHTML =
    `<div class="dialog-overlay"><section class="dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header><h3>${title}</h3><button class="quiet" data-action="close-modal" aria-label="Close dialog">${icon("close")}</button></header><div class="dialog-body">${body}<div class="dialog-actions"><button data-action="close-modal">Cancel</button><button class="${action === "confirm-fault" ? "danger" : "primary"}" data-action="${action}">${label}</button></div></div></section></div>`;
  $("#modal-root select, #modal-root button")?.focus();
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
  dialog(
    esc(n.name),
    `<p class="mono">${esc(n.id)}, ${n.type}, island ${n.island}</p><p>${n.type === "CONSUMER" ? `${num(n.suppliedMW)} / ${num(n.demandMW)} MW, ${esc(statusLabel(n))}` : n.type === "SOURCE" ? `${num(n.baseMW)} MW generation capacity` : n.failed ? "Failed substation" : "Operational substation"}</p><p class="muted small">Repairs are automatically queued after a fault.</p><input type="hidden" id="inspect-id" value="${esc(id)}">`,
    n.failed ? "show-repairs" : "inspect-fail",
    n.failed ? "View repair queue" : "Fail this node",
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
    content = `<h3>Fibonacci heap, ${snapshot.eventQueue.size} pending events</h3><p class="muted small">Actual parent links, degrees and marks from the heap. Equal timestamps use insertion order.</p><div class="table-wrap"><table><thead><tr><th>ID / parent</th><th>Time (s)</th><th>Event</th><th>Degree</th><th>Mark</th></tr></thead><tbody>${snapshot.eventQueue.nodes.map((n) => `<tr><td class="mono">${n.id} / ${n.parent ?? "root"}</td><td>${num(n.time, 0)}</td><td>${esc(n.kind)}</td><td>${n.degree}</td><td>${n.marked ? "Yes" : "No"}</td></tr>`).join("")}</tbody></table></div><div class="notice">${esc(snapshot.complexity.eventQueue)}</div>${repairsView()}`;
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
  $("#modal-root").innerHTML =
    `<div class="drawer-overlay"><aside class="drawer" role="dialog" aria-modal="true" aria-label="Data Structure Inspector"><header><div><h3>Data Structure Inspector</h3><p class="small muted" style="margin:7px 0 0">Live snapshot from the C engine at ${esc(state.clock)}</p></div><button class="quiet" data-action="close-inspector" aria-label="Close inspector">${icon("close")}</button></header><div class="tabs">${["Red-Black Tree", "Segment Tree", "Event Queue", "Graph"].map((x) => `<button data-inspector="${x}" class="${x === tab ? "active" : ""}">${x}</button>`).join("")}</div><div class="panel-body">${content}</div></aside></div>`;
  const target =
    focusedTab &&
    [...$("#modal-root").querySelectorAll("[data-inspector]")].find(
      (b) => b.dataset.inspector === focusedTab,
    );
  (target || $('#modal-root [data-action="close-inspector"]'))?.focus({
    preventScroll: true,
  });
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
  const button = e.target.closest("button,[data-node],[data-edge]");
  if (!button) return;
  if (button.dataset.page) {
    closeModal();
    ui.inspector = null;
    await navigate(button.dataset.page);
    return;
  }
  if (button.dataset.bottom) {
    ui.bottom = button.dataset.bottom;
    render();
    return;
  }
  if (button.dataset.inspector) {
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
      ui.bottom = "Repairs";
      render();
    }
    return;
  }
  const action = button.dataset.action;
  if (action === "play" || action === "pause")
    await mutate("play", { playing: action === "play" });
  else if (action === "step") await mutate("step");
  else if (action === "reset") await mutate("reset");
  else if (action === "toggle-3d") {
    ui.view3d = !ui.view3d;
    render();
  }
  else if (action === "demo") {
    ui.page = "Simulator";
    ui.bottom = "Timeline";
    await mutate("demo");
  } else if (action === "sample") await mutate("setup", { dataset: "demo" });
  else if (action === "close-modal") closeModal();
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
    ui.bottom = "Repairs";
    render();
  } else if (action === "spike")
    await mutate("spike", {
      fromArea: Number($("#spike-from").value),
      toArea: Number($("#spike-from").value),
      percent: ui.percent,
    });
  else if (action === "confirm-spike")
    await mutate("spike", {
      fromArea: Number($("#range-from").value),
      toArea: Number($("#range-to").value),
      percent: Number($("#range-percent").value),
    });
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
document.addEventListener("input", (e) => {
  if (e.target.id === "spike-percent") {
    ui.percent = Number(e.target.value);
    $("#spike-value").textContent = `+${ui.percent}%`;
  }
});
document.addEventListener("change", async (e) => {
  const x = e.target;
  if (x.id === "spike-from") ui.from = Number(x.value);
  if (x.id === "spike-to") ui.to = Number(x.value);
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
    if (changed) render();
    if (structuresChanged) {
      ui.vulnerability = null;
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
setInterval(refresh, 1000);
