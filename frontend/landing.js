// GridGuard landing page. Reads the live C server where it can; never changes the grid
// unless the visitor presses a button that says so (Run the demo, Load a grid).
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const num = (n, d = 1) => Number(n).toLocaleString("en-US", { maximumFractionDigits: d });
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const DATASET = { demo: "the 20-node teaching grid", ieee14: "the IEEE 14-bus grid", random100: "a random 100-node grid", random1000: "a random 1,000-node grid", random5000: "a random 5,000-node grid", custom: "your imported grid" };

let grid = null;
// Show the address the page was actually served from (localhost or the hosted URL).
const LOCAL = /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(location.host);
$$("[data-host]").forEach((e) => (e.textContent = location.host + (e.dataset.host || "")));
$$("[data-host-note]").forEach((e) => (e.textContent = LOCAL ? `Running locally on ${location.host}` : `Served by the C engine at ${location.host}`));
async function getJSON(path, options) {
  const r = await fetch(path, options);
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
}
function toast(text) {
  const t = $("[data-toast]");
  t.textContent = text;
  t.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("show"), 3200);
}

/* ---------------- live numbers ---------------- */
async function refresh() {
  try {
    grid = await getJSON("/api/grid");
  } catch {
    $$("[data-live='dataset']").forEach((e) => (e.textContent = "start the C server to see live numbers"));
    return;
  }
  const s = grid.summary;
  const set = (k, v) => $$(`[data-live="${k}"]`).forEach((e) => (e.textContent = v));
  set("recompute", `${num(s.recomputeMs, 2)} ms`);
  set("dataset", `on ${DATASET[grid.dataset] || "the loaded grid"}`);
  set("served", num(s.suppliedMW, 0));
  set("servedLong", `${num(s.suppliedMW, 0)} MW`);
  set("islands", num(s.islands, 0));
  drawDots();
}
refresh();
setInterval(refresh, 5000);

/* ---------------- demo / load buttons ---------------- */
async function go(path, body, message) {
  toast(message);
  try {
    await getJSON(path, { method: "POST", body: JSON.stringify(body || {}) });
    location.href = "/app";
  } catch (e) {
    toast(`Could not reach the C server: ${e.message}`);
  }
}
document.addEventListener("click", (e) => {
  const demo = e.target.closest("[data-demo]");
  if (demo) go("/api/demo", {}, "Starting the demo story…");
  const load = e.target.closest("[data-load]");
  if (load) go("/api/setup", { dataset: load.dataset.load }, `Loading ${DATASET[load.dataset.load] || "the grid"}…`);
});

/* ---------------- feature tabs with the floating card ---------------- */
const CARDS = [
  {
    title: "Substation S4", tag: ["Failed", ""], big: "2", unit: "islands",
    steps: [["✕", "red", "Isolate S4 and its lines", "graph"], ["✓", "", "Rebuild connected islands", "DSU"], ["✓", "", "Rerun priority allocation", "Dinic"], ["✓", "", "Send a repair crew", "queue"]],
    foot: "One fault, recomputed in well under a millisecond",
  },
  {
    title: "Priority allocation", tag: ["120 of 207 MW", "lime"], big: "12", unit: "MW to the hospital",
    steps: [["✓", "", "Hospital Network, tier 1", "12 / 12"], ["✕", "red", "Industrial Area, tier 2", "0 / 70"], ["!", "lime", "Residential Area 4, tier 3", "18 / 35"], ["✓", "", "Residential Areas 1–3", "90 / 90"]],
    foot: "After S4 fails on the teaching grid",
  },
  {
    title: "Repair S4", tag: ["In progress", "lime"], big: "5", unit: "simulated minutes",
    steps: [["✓", "", "Fault logged", "08:00"], ["✓", "", "Crew dispatched", "08:00"], ["!", "lime", "Repair completes", "08:05"], ["·", "lime", "Full supply restored", "207 MW"]],
    foot: "Events ordered by a Fibonacci heap",
  },
];
let weakCard = {
  title: "Weak points", tag: ["Before any failure", "lime"], big: "–", unit: "single points of failure",
  steps: [], foot: "Tarjan articulation points and bridges",
};
async function loadWeak() {
  try {
    const v = await getJSON("/api/vulnerabilities");
    const all = [...v.nodes.map((n) => ({ ...n, kind: "node" })), ...v.bridges.map((n) => ({ ...n, kind: "line" }))].sort((a, b) => b.affectedMW - a.affectedMW);
    const name = (id) => grid?.nodes.find((n) => n.id === id)?.name || id;
    weakCard = {
      ...weakCard,
      big: String(all.length),
      steps: all.slice(0, 4).map((w) => ["!", "lime", `${w.id} cuts off ${w.areasAffected.map(name).join(", ") || "no area"}`, `${num(w.affectedMW, 0)} MW`]),
      foot: "Live from Tarjan on the loaded grid",
    };
  } catch {}
}
const cardFor = (i) => (i === 3 ? weakCard : CARDS[i]);
let tab = 0, tabTimer = 0;
const CYCLE = 6000;
function showTab(i, user = false) {
  tab = i;
  $$(".tabs4 [role=tab]").forEach((b, k) => b.setAttribute("aria-selected", String(k === i)));
  const card = $(".float-card");
  const c = cardFor(i);
  const paint = () => {
    $("[data-fc=title]").textContent = c.title;
    const tag = $("[data-fc=tag]");
    tag.textContent = c.tag[0];
    tag.className = `tag ${c.tag[1]}`;
    $("[data-fc=big]").textContent = c.big;
    $("[data-fc=unit]").textContent = c.unit;
    $("[data-fc=steps]").innerHTML = c.steps.map(([ic, tone, label, value]) => `<li><span class="ic ${tone}">${ic}</span><span>${esc(label)}</span><span>${esc(value)}</span></li>`).join("") || '<li><span class="ic lime">·</span><span>Reading the grid…</span><span></span></li>';
    $("[data-fc=foot]").textContent = c.foot;
    card.classList.remove("swap");
  };
  if (reduced) paint();
  else {
    card.classList.add("swap");
    setTimeout(paint, 180);
  }
  clearTimeout(tabTimer);
  if (!user && !reduced) tabTimer = setTimeout(() => showTab((tab + 1) % 4), CYCLE);
  $(".tabs4").classList.toggle("paused", user || reduced);
}
$(".tabs4").style.setProperty("--cycle", `${CYCLE}ms`);
$$(".tabs4 [role=tab]").forEach((b, i) => b.addEventListener("click", () => showTab(i, true)));
$(".tabs4").addEventListener("keydown", (e) => {
  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
  const next = (tab + (e.key === "ArrowRight" ? 1 : 3)) % 4;
  showTab(next, true);
  $$(".tabs4 [role=tab]")[next].focus();
});
loadWeak().then(() => showTab(0));

/* ---------------- CSV → grid node graph ---------------- */
const graphRoot = $("[data-graph-root]");
const connected = new Set();
function centre(el) {
  const r = el.getBoundingClientRect(), g = graphRoot.getBoundingClientRect();
  return [r.left + r.width / 2 - g.left, r.top + r.height / 2 - g.top];
}
function curve([x1, y1], [x2, y2]) {
  const dx = Math.max(40, Math.abs(x2 - x1) * 0.5);
  return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
}
function drawWires() {
  const svg = $(".wires");
  if (getComputedStyle(svg).display === "none") return;
  const hub = $(".gnode.hub");
  const paths = [];
  for (let i = 0; i < 4; i++) {
    const from = centre($(`[data-port="${i}"]`)), to = centre($(`[data-slot="${i}"] i`));
    paths.push(`<path class="${connected.has(i) ? "live" : "idle"}" d="${curve(from, to)}"/>`);
  }
  const ready = connected.size === 4;
  const hr = hub.getBoundingClientRect(), g = graphRoot.getBoundingClientRect();
  $$(".gnode.outn").forEach((o, k) => {
    const start = [hr.right - g.left, hr.top - g.top + 60 + k * 46];
    const r = o.getBoundingClientRect();
    const end = [r.left - g.left, r.top - g.top + r.height / 2];
    paths.push(`<path class="${ready && o.classList.contains("on") ? "live" : "idle"}" d="${curve(start, end)}"/>`);
  });
  svg.innerHTML = paths.join("");
}
function updateGraph() {
  $$(".gnode.in").forEach((n) => n.classList.toggle("on", connected.has(Number(n.dataset.in))));
  $$("[data-slot]").forEach((li) => li.classList.toggle("on", connected.has(Number(li.dataset.slot))));
  const ready = connected.size === 4;
  $("[data-hub-state]").textContent = ready ? "Live grid · 4/4" : `Waiting for inputs · ${connected.size}/4`;
  $("[data-graph-hint]").textContent = ready ? "Grid ready. Every view of the simulator now has data." : `Click a dot on the left to connect it. ${connected.size} of 4 connected.`;
  $$(".gnode.outn").forEach((o, k) => {
    clearTimeout(o._t);
    if (!ready) {
      o.classList.remove("on");
      $(".wait span", o).textContent = "Waiting for grid";
      return;
    }
    o._t = setTimeout(() => {
      o.classList.add("on");
      $(".wait span", o).textContent = "Ready";
      drawWires();
    }, reduced ? 0 : 250 + k * 220);
  });
  drawWires();
}
graphRoot.addEventListener("click", (e) => {
  const port = e.target.closest("[data-port]");
  if (!port) return;
  const i = Number(port.dataset.port);
  connected.has(i) ? connected.delete(i) : connected.add(i);
  updateGraph();
});
$("[data-graph=reset]").addEventListener("click", () => {
  connected.clear();
  updateGraph();
});
$("[data-graph=all]").addEventListener("click", () => {
  [0, 1, 2, 3].forEach((i, k) =>
    setTimeout(() => {
      connected.add(i);
      updateGraph();
    }, reduced ? 0 : k * 280),
  );
});
new ResizeObserver(drawWires).observe(graphRoot);
document.fonts?.ready.then(drawWires);
connected.add(0);
updateGraph();

/* ---------------- dotted priority map ---------------- */
const canvas = $(".dots");
let spots = [], callout = 0;
function rng(seed) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
}
function footprint(w, h) {
  // a seeded, organic city outline on the right two-thirds: many soft blobs summed
  // into a density field, with a ragged edge from per-dot jitter
  const r = rng(7), blobs = [];
  for (let i = 0; i < 34; i++) blobs.push([w * (0.36 + r() * 0.62), h * (0.08 + r() * 0.84), Math.min(w, h) * (0.035 + r() * 0.065)]);
  const jitter = rng(19);
  return (x, y) => {
    let d = 0;
    for (const [bx, by, br] of blobs) d += Math.exp(-((x - bx) ** 2 + (y - by) ** 2) / (2 * br * br));
    return d > 0.75 + jitter() * 0.4;
  };
}
function drawDots() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  const inside = footprint(w, h), r = rng(3), gap = 14;
  const field = [];
  for (let y = gap; y < h; y += gap)
    for (let x = gap; x < w; x += gap)
      if (inside(x, y)) {
        field.push([x, y]);
        const shade = 0.14 + r() * 0.3;
        ctx.fillStyle = `rgba(233,230,239,${shade})`;
        ctx.beginPath();
        ctx.arc(x, y, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
  if (!grid || !field.length) return;
  // place each consumer on a stable dot of the outline
  const consumers = grid.consumers.slice().sort((a, b) => a.priority - b.priority || b.demandMW - a.demandMW).slice(0, 8);
  const pick = rng(11);
  // keep highlighted consumers clear of the stats box in the bottom-right corner
  const open = field.filter(([x, y]) => !(x > w - 420 && y > h - 230) && y < h - 40);
  spots = consumers.map((c, k) => {
    const [x, y] = open[Math.floor(pick() * open.length)];
    return { c, x, y, k };
  });
  for (const s of spots) {
    const tone = s.c.status === "RESTORED" ? "#d2fa02" : s.c.status === "LIMITED" ? "#f5b400" : "#e5484d";
    ctx.fillStyle = tone;
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    hex(ctx, s.x, s.y, 5, tone);
  }
  // one consumer at a time gets a label, like a live readout
  const s = spots[callout % spots.length];
  // the roaming label needs room; on narrow screens the lit dots speak for themselves
  if (s && w > 700) {
    const label = `${s.c.name.toUpperCase()}  ${num(s.c.suppliedMW, 0)} / ${num(s.c.demandMW, 0)} MW`;
    ctx.font = "13px 'Geist Mono', monospace";
    const tw = ctx.measureText(label).width;
    const lx = Math.min(w - tw - 20, s.x + 16);
    ctx.fillStyle = "rgba(6,5,8,0.8)";
    ctx.fillRect(lx - 8, s.y - 12, tw + 16, 24);
    ctx.fillStyle = s.c.status === "RESTORED" ? "#d2fa02" : s.c.status === "LIMITED" ? "#f5b400" : "#ff8a8d";
    ctx.fillText(label, lx, s.y + 4);
    $("[data-network-sr]").textContent = `${s.c.name}: ${num(s.c.suppliedMW, 0)} of ${num(s.c.demandMW, 0)} megawatts, priority ${s.c.priority}.`;
  }
}
function hex(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i * Math.PI) / 3;
    ctx[i ? "lineTo" : "moveTo"](x + r * Math.cos(a), y + r * Math.sin(a));
  }
  ctx.closePath();
  ctx.fill();
}
new ResizeObserver(drawDots).observe(canvas);
if (!reduced)
  setInterval(() => {
    callout++;
    drawDots();
  }, 2600);

/* ---------------- API runner ---------------- */
const k = (t) => `<span class="tk-k">${t}</span>`, s = (t) => `<span class="tk-s">${esc(t)}</span>`, f = (t) => `<span class="tk-f">${t}</span>`, c = (t) => `<span class="tk-c">${esc(t)}</span>`;
const CALLS = [
  {
    path: "/api/grid",
    code: [c("// Read the whole grid: nodes, lines, flows, summary"), `${k("const")} res = ${k("await")} ${f("fetch")}(${s(`"${location.origin}/api/grid"`)});`, `${k("const")} grid = ${k("await")} res.${f("json")}();`, "", `${f("console")}.log(grid.summary.coveragePercent);`, `${f("console")}.log(grid.consumers.${f("map")}(c => c.status));`],
    trim: (d) => ({ dataset: d.dataset, clock: d.clock, playing: d.playing, summary: pick(d.summary, ["nodes", "edges", "demandMW", "suppliedMW", "coveragePercent", "islands", "failed", "recomputeMs"]), consumers: d.consumers.slice(0, 3).map((x) => pick(x, ["id", "name", "priority", "suppliedMW", "demandMW", "status"])), "…": `${d.consumers.length - 3} more consumers, ${d.nodes.length} nodes, ${d.edges.length} lines` }),
  },
  {
    path: "/api/vulnerabilities",
    code: [c("// Tarjan: which single failures would cut someone off?"), `${k("const")} v = ${k("await")} (${k("await")} ${f("fetch")}(${s('"/api/vulnerabilities"')})).${f("json")}();`, "", `${k("for")} (${k("const")} n ${k("of")} v.nodes)`, `  ${f("console")}.log(n.id, n.affectedMW, ${s('"MW at risk"')});`],
    trim: (d) => ({ basis: d.basis, nodes: d.nodes.slice(0, 4), bridges: d.bridges.slice(0, 2), "…": `${Math.max(0, d.nodes.length - 4)} more nodes, ${Math.max(0, d.bridges.length - 2)} more bridges` }),
  },
  {
    path: "/api/structures",
    code: [c("// Snapshots of the structures inside the engine"), `${k("const")} st = ${k("await")} (${k("await")} ${f("fetch")}(${s('"/api/structures"')})).${f("json")}();`, "", `${f("console")}.log(st.rbTree.root);        ${c("// red-black tree root")}`, `${f("console")}.log(st.segmentTree.totalMW);${c(" // demand sum")}`, `${f("console")}.log(st.sheddingOrder);      ${c("// who is cut first")}`],
    trim: (d) => ({ rbTree: { root: d.rbTree.root, nodes: d.rbTree.nodes.slice(0, 3) }, segmentTree: pick(d.segmentTree, ["size", "totalMW", "maxMW"]), eventQueue: { size: d.eventQueue.size }, sheddingOrder: d.sheddingOrder, complexity: d.complexity }),
  },
  {
    path: "/api/events",
    code: [c("// Event timeline, repair queue and supply history"), `${k("const")} ev = ${k("await")} (${k("await")} ${f("fetch")}(${s('"/api/events"')})).${f("json")}();`, "", `ev.events.${f("forEach")}(e => ${f("console")}.log(e.clock, e.kind, e.message));`],
    trim: (d) => ({ events: d.events.slice(-4), repairs: d.repairs.slice(-2), "…": `${d.history.length} history samples` }),
  },
  {
    path: "/api/fail",
    post: true,
    code: [c("// What the Inject menu sends. This changes the live grid,"), c("// so it is not run from this page."), `${k("await")} ${f("fetch")}(${s('"/api/fail"')}, {`, `  method: ${s('"POST"')},`, `  body: JSON.${f("stringify")}({ type: ${s('"node"')}, id: ${s('"S4"')} }),`, "});", c("// → the full new grid state, recomputed in C")],
  },
];
function pick(o, keys) {
  return Object.fromEntries(keys.filter((key) => key in o).map((key) => [key, o[key]]));
}
function pretty(value) {
  const json = JSON.stringify(value, null, 2);
  return esc(json).replace(/(&quot;(?:[^&]|&(?!quot;))*?&quot;)(\s*:)?|\b(-?\d+(?:\.\d+)?)\b/g, (m, str, colon, n) => (str ? (colon ? `<span class="k">${str}</span>${colon}` : `<span class="s">${str}</span>`) : `<span class="n">${n}</span>`));
}
let call = 0;
function showCall(i) {
  call = i;
  $$(".api-tabs [role=tab]").forEach((b, n) => b.setAttribute("aria-selected", String(n === i)));
  const cfg = CALLS[i];
  $("[data-code]").innerHTML = cfg.code.map((line) => `<span class="ln">${line || " "}</span>`).join("");
  $("[data-run]").disabled = !!cfg.post;
  $("[data-json]").innerHTML = cfg.post ? esc("Not run here: it would fail substation S4 on the grid you are\nusing. Try it from the Inject event menu in the simulator.") : esc("Press Run to call the live C server.");
  for (const key of ["rtt", "size", "recompute"]) $(`[data-m="${key}"]`).textContent = "–";
  $("[data-rs-state]").innerHTML = `<i class="dot"></i>${cfg.post ? "POST, shown only" : "Ready"}`;
}
async function run() {
  const cfg = CALLS[call];
  if (cfg.post) return;
  const state = $("[data-rs-state]");
  state.className = "busy";
  state.innerHTML = '<i class="dot"></i>Calling…';
  const t0 = performance.now();
  try {
    const r = await fetch(cfg.path);
    const text = await r.text();
    const ms = performance.now() - t0;
    const data = JSON.parse(text);
    $("[data-json]").innerHTML = pretty(cfg.trim(data));
    $('[data-m="rtt"]').textContent = `${num(ms, 1)} ms`;
    $('[data-m="size"]').textContent = text.length > 1024 ? `${num(text.length / 1024, 1)} KB` : `${text.length} B`;
    const rec = data.summary?.recomputeMs ?? grid?.summary?.recomputeMs;
    $('[data-m="recompute"]').textContent = rec != null ? `${num(rec, 2)} ms` : "–";
    state.className = "";
    state.innerHTML = '<i class="dot"></i>200 OK';
  } catch (e) {
    state.className = "";
    state.innerHTML = '<i class="dot" style="background:var(--red)"></i>Server offline';
    $("[data-json]").textContent = LOCAL ? "Start the server with `mingw32-make run` (or `make run`) and press Run again." : "The server did not answer. A free host may be waking up; try again in a minute.";
  }
}
$$(".api-tabs [role=tab]").forEach((b, i) =>
  b.addEventListener("click", () => {
    showCall(i);
    run();
  }),
);
$("[data-run]").addEventListener("click", run);
showCall(0);
new IntersectionObserver((entries, o) => {
  if (entries.some((e) => e.isIntersecting)) {
    o.disconnect();
    run();
  }
}).observe($("#api-demo"));

/* ---------------- data-structure catalog ---------------- */
let structures = null;
const ROWS = (head, rows) => `<table><tbody>${rows.map((r) => `<tr>${r.map((cell, i) => (i ? `<td class="mono">${cell}</td>` : `<th>${cell}</th>`)).join("")}</tr>`).join("")}</tbody></table>`;
const live = (title, note, body) => `<div class="live-box"><div class="lb-head">${title}<span>${note}</span></div>${body}</div>`;
const clock = (t) => {
  const d = ((t % 86400) + 86400) % 86400;
  return `${String(Math.floor(d / 3600)).padStart(2, "0")}:${String(Math.floor((d % 3600) / 60)).padStart(2, "0")}`;
};
const CATALOG = [
  { code: "Dn", name: "maxflow", label: "Dinic max-flow", file: "maxflow.c", chips: ["algorithm", "complexity:maxFlow", "tiered"],
    desc: "Level graph plus blocking flows. Run once per priority tier on the surviving grid.",
    where: "Decides how many megawatts each consumer gets after every change, hospitals first.",
    live: () => {
      const tiers = [1, 2, 3].map((p) => grid.consumers.filter((c) => c.priority === p)).filter((t) => t.length);
      return live("Allocation by tier", "live", ROWS("", tiers.map((t) => [`Tier ${t[0].priority}`, `${num(t.reduce((a, c) => a + c.suppliedMW, 0))} / ${num(t.reduce((a, c) => a + c.demandMW, 0))} MW`])));
    } },
  { code: "Tj", name: "tarjan", label: "Tarjan bridges", file: "tarjan.c", chips: ["algorithm", "O(V + E)", "lowlink"],
    desc: "One depth-first pass finds articulation points and bridges of the undirected grid.",
    where: "Powers the vulnerability report: assets whose loss would cut an area off from every source.",
    live: async () => {
      const v = await getJSON("/api/vulnerabilities");
      return live("Single points of failure", `${v.nodes.length} nodes, ${v.bridges.length} lines`, ROWS("", v.nodes.slice(0, 4).map((n) => [n.id, `${num(n.affectedMW, 0)} MW at risk`])));
    } },
  { code: "Uf", name: "dsu", label: "Union–Find", file: "dsu.c", chips: ["path compression", "union by size", "complexity:dsu"],
    desc: "Disjoint sets over the surviving lines, rebuilt after each change.",
    where: "Counts islands and tells every node which island it is in, so cut-off areas show at once.",
    live: () => {
      const by = {};
      grid.nodes.forEach((n) => (by[n.island] = (by[n.island] || 0) + 1));
      return live("Islands now", `${grid.summary.islands} island${grid.summary.islands === 1 ? "" : "s"}`, ROWS("", Object.entries(by).sort((a, b) => a[0] - b[0]).slice(0, 5).map(([i, count]) => [Number(i) < 0 ? "Isolated" : `Island ${i}`, `${count} nodes`])));
    } },
  { code: "Fh", name: "fibheap", label: "Fibonacci heap", file: "fibheap.c", chips: ["complexity:eventQueue"],
    desc: "Lazy root list with cascading cuts, ordered by simulation time.",
    where: "The event timeline: scheduled repairs, demand profile changes and demo steps pop in time order.",
    live: () => live("Next events", `${structures.eventQueue.size} queued`, ROWS("", structures.eventQueue.nodes.slice(0, 4).map((e) => [clock(e.time), e.kind.toLowerCase().replaceAll("_", " ")]))) },
  { code: "Rb", name: "rbtree", label: "Red–black tree", file: "rbtree.c", chips: ["complexity:rbTree"],
    desc: "Balanced search tree keyed by priority, then demand.",
    where: "Holds consumers in shedding order, so the allocator walks them from most to least critical.",
    live: () => live("Shedding order", `root ${structures.rbTree.root}`, ROWS("", structures.rbTree.nodes.slice(0, 5).map((n) => [`<span class="${n.color === "RED" ? "red-node" : ""}">${esc(n.id)}</span>`, `${n.color.toLowerCase()}, priority ${n.priority}, ${num(n.demandMW)} MW`]))) },
  { code: "Sg", name: "segtree", label: "Segment tree", file: "segtree.c", chips: ["lazy propagation", "complexity:segmentTree"],
    desc: "Range sums and maxima over consumer areas with lazy multipliers.",
    where: "Applies a regional demand spike to a range of areas in one update and reads demand back per area.",
    live: () => live("Demand by area", `total ${num(structures.segmentTree.totalMW)} MW`, ROWS("", structures.segmentTree.nodes.slice(0, 5).map((n) => [`Areas ${n.left}–${n.right}`, `${num(n.sumMW)} MW, max ${num(n.maxMW)}`]))) },
  { code: "Sl", name: "skiplist", label: "Skip list", file: "skiplist.c", chips: ["16 levels", "O(log n) expected"],
    desc: "Probabilistic sorted list with express lanes.",
    where: "Ranks consumers by unmet demand, for the most-affected list in the inspector.",
    live: () => live("Most affected now", `${structures.overloaded.length} short of power`, structures.overloaded.length ? ROWS("", structures.overloaded.slice(0, 4).map((o) => [esc(o.id), `${num(o.deficitMW)} MW short`])) : '<table><tbody><tr><th>Nobody is short of power right now.</th></tr></tbody></table>') },
  { code: "Ht", name: "hashtable", label: "Hash table", file: "hashtable.c", chips: ["open addressing", "linear probing", "O(1) average"],
    desc: "Grows at half full and keeps tombstones for deletions.",
    where: "Turns any ID or name from the CSV or the API into a node index, so lookups never scan the grid.",
    live: () => live("Lookups", "id or name → index", ROWS("", grid.nodes.slice(0, 4).map((n, i) => [esc(n.id), `${i}  ·  “${esc(n.name)}” → ${i}`]))) },
  { code: "Gr", name: "graph", label: "Adjacency list", file: "graph.c", chips: ["O(V + E) memory", "parallel lines"],
    desc: "Index-linked adjacency lists with per-line capacity, flow and failure flags.",
    where: "The grid itself. Every other algorithm reads it, and failures only flip flags on it.",
    live: () => {
      const deg = {};
      grid.edges.forEach((e) => ((deg[e.from] = (deg[e.from] || 0) + 1), (deg[e.to] = (deg[e.to] || 0) + 1)));
      return live("Busiest nodes", `${grid.nodes.length} nodes, ${grid.edges.length} lines`, ROWS("", Object.entries(deg).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id, d]) => [esc(id), `${d} lines`])));
    } },
  { code: "Q", name: "queue", label: "FIFO queue", file: "queue.c", chips: ["circular buffer", "O(1) push and pop"],
    desc: "A growable ring buffer.",
    where: "The repair crew: failed assets wait their turn and are fixed in the order they broke.",
    live: () => live("Repair queue", `${structures.repairQueue.length} waiting`, structures.repairQueue.length ? ROWS("", structures.repairQueue.slice(0, 4).map((r, i) => [`#${i + 1}`, esc(r.id || r)])) : '<table><tbody><tr><th>No repairs waiting. Fail an asset to fill it.</th></tr></tbody></table>') },
  { code: "Bh", name: "binaryheap", label: "Binary heap", file: "binaryheap.c", chips: ["O(log n) insert and pop", "stable ties"],
    desc: "Array heap with a sequence number so equal keys keep their order.",
    where: "The benchmark's baseline against the Fibonacci heap on the same seeded workload.",
    live: () => live("Recorded benchmark", "100,000 insert + drain", ROWS("", [["Binary heap", "21.1 ms"], ["Fibonacci heap", "103.4 ms"]])) },
];
function chipText(ch) {
  if (!ch.startsWith("complexity:")) return ch;
  const key = ch.slice(11);
  return structures?.complexity?.[key] || ch.replace("complexity:", "");
}
let active = 0;
async function showStructure(i) {
  active = i;
  $$("[data-rail] button").forEach((b, n) => b.setAttribute("aria-selected", String(n === i)));
  const s = CATALOG[i];
  const box = $("[data-detail]");
  box.innerHTML = `<h3><span>◆</span>${esc(s.label)}</h3><p class="desc">${esc(s.desc)}</p><div class="chips">${s.chips.map((ch) => `<span>${esc(chipText(ch))}</span>`).join("")}<span class="mono">${s.file}</span></div><div class="where"><h4>Where GridGuard uses it</h4><p>${esc(s.where)}</p></div><div data-live-box>${live("Live from the engine", "loading…", "")}</div>`;
  try {
    if (!grid) await refresh();
    if (!structures) structures = await getJSON("/api/structures");
    const html = await s.live();
    if (active === i) $("[data-live-box]", box).innerHTML = html;
  } catch {
    if (active === i) $("[data-live-box]", box).innerHTML = live("Live from the engine", "server offline", '<table><tbody><tr><th>Start the C server to see this structure live.</th></tr></tbody></table>');
  }
}
$("[data-rail]").innerHTML = CATALOG.map((s, i) => `<button role="tab" aria-selected="${i === 0}" title="${esc(s.label)}" aria-label="${esc(s.label)}">${s.code}</button>`).join("");
$$("[data-rail] button").forEach((b, i) => b.addEventListener("click", () => showStructure(i)));
$("[data-rail]").addEventListener("keydown", (e) => {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  e.preventDefault();
  const next = (active + (e.key === "ArrowDown" ? 1 : CATALOG.length - 1)) % CATALOG.length;
  showStructure(next);
  $$("[data-rail] button")[next].focus();
});
showStructure(0);

/* ---------------- datasets ---------------- */
const PLANS = {
  teach: [
    { id: "demo", name: "Teaching grid", note: "The guided failure story from the README.", big: "20", unit: "nodes, 23 lines", tag: "Start here", feature: true, list: ["1 plant, 400 MW", "6 consumers, 3 tiers", "Demo mode script", "Full N−1 ranking"] },
    { id: "ieee14", name: "IEEE 14-bus", note: "A classic test system, adapted to this model.", big: "30", unit: "nodes, 36 lines", list: ["5 generation sources", "11 consumers", "Full N−1 ranking", "Every building in 3D"] },
    { id: "random100", name: "Random 100", note: "A seeded sparse grid for quick scaling checks.", big: "100", unit: "nodes, 199 lines", list: ["66 consumers", "0.3 ms recorded recompute", "Full 3D city", "Seed 42"] },
    { csv: true, name: "Your own grid", note: "Two CSV files, validated in C before they replace anything.", big: "CSV", unit: "nodes.csv + edges.csv", list: ["Quoted fields and CRLF", "Clear row-level errors", "Failed imports keep the old grid", "Up to the node limit"] },
  ],
  stress: [
    { id: "random1000", name: "Random 1,000", note: "Where the data structures start to matter.", big: "1,000", unit: "nodes, 1,999 lines", tag: "Benchmark", feature: true, list: ["666 consumers", "17.5 ms recorded recompute", "Instanced 3D towers", "N−1 on first 128 assets"] },
    { id: "random5000", name: "Random 5,000", note: "The largest bundled grid.", big: "5,000", unit: "nodes, 9,999 lines", list: ["3,333 consumers", "218 ms recorded recompute", "Instanced 3D towers", "N−1 on first 128 assets"] },
    { id: "demo", name: "Teaching grid", note: "Back to the 20-node grid for the story.", big: "20", unit: "nodes, 23 lines", list: ["Guided failure story", "Readable 3D labels", "Full N−1 ranking", "Demo mode script"] },
    { csv: true, name: "Your own grid", note: "Import a pair of CSV files from Grid setup.", big: "CSV", unit: "nodes.csv + edges.csv", list: ["Same validation in C", "Same algorithms", "Same live API", "Same 3D city"] },
  ],
};
function showPlans(scale) {
  $$("[data-scale]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.scale === scale)));
  $("[data-plans]").innerHTML = PLANS[scale]
    .map((p) => `<article class="plan${p.feature ? " feature" : ""}"><div class="plan-top"><header>${esc(p.name)}${p.tag ? `<em>${esc(p.tag)}</em>` : ""}</header><p>${esc(p.note)}</p><div class="plan-big">${esc(p.big)}<small>${esc(p.unit)}</small></div></div><div class="plan-body"><h5>${p.csv ? "Import with:" : "Includes:"}</h5><ul>${p.list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>${p.csv ? '<a class="btn outline" href="/app#setup">Open grid setup</a>' : `<button class="btn ${p.feature ? "light" : "outline"}" data-load="${p.id}">Load in simulator</button>`}</div></article>`)
    .join("");
}
$$("[data-scale]").forEach((b) => b.addEventListener("click", () => showPlans(b.dataset.scale)));
showPlans("teach");
