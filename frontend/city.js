// GridGuard city: an isometric night city built from the live grid.
// Towers are grid nodes (height = MW), glowing streets are transmission lines,
// moving light streaks are power flow. Rendering only; all state comes from C.
import * as THREE from "three";
import { EffectComposer } from "/assets/three/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "/assets/three/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "/assets/three/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "/assets/three/jsm/postprocessing/OutputPass.js";

const COLORS = {
  bg: 0x060508,
  ground: 0x0d0b14,
  facade: 0x1b1730,
  roof: 0x2a2542,
  violet: new THREE.Color("#8d6bff"),
  violetDim: new THREE.Color("#3a2f6b"),
  lavender: new THREE.Color("#b9a4ff"),
  white: new THREE.Color("#f4f1ff"),
  pink: new THREE.Color("#ff7be5"),
  red: new THREE.Color("#ff2d3d"),
  lime: new THREE.Color("#d2fa02"),
};
const SCALE = 0.072; // layout px -> world units
const STEP = 2.2; // street lattice spacing in world units
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

// deterministic noise so the city looks the same on every load
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function windowTexture(seed, lit = 0.16) {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 256;
  const g = c.getContext("2d"),
    r = rng(seed);
  g.fillStyle = "#000";
  g.fillRect(0, 0, 64, 256);
  // vertical fins
  for (let x = 0; x < 64; x += 8) {
    g.fillStyle = "rgba(120,100,200,0.05)";
    g.fillRect(x, 0, 1, 256);
  }
  for (let y = 6; y < 250; y += 12)
    for (let x = 4; x < 60; x += 10) {
      const v = r();
      if (v < lit) {
        g.fillStyle = v < lit * 0.2 ? "#d8cfe8" : v < lit * 0.6 ? "#8f80d0" : "#4b3f8a";
        g.fillRect(x, y, 5, 4);
      }
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function groundTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#100e1a";
  g.fillRect(0, 0, 256, 256);
  const r = rng(7);
  for (let i = 0; i < 4000; i++) {
    g.fillStyle = `rgba(255,255,255,${r() * 0.012})`;
    g.fillRect(r() * 256, r() * 256, 1, 1);
  }
  g.strokeStyle = "rgba(0,0,0,0.55)";
  g.lineWidth = 3;
  g.strokeRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(140,120,220,0.06)";
  g.lineWidth = 1;
  g.strokeRect(2, 2, 252, 252);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Street-light bounce: facades glow violet at street level and fade upward, so dark
// towers separate from the dark background (the look of the reference render).
const BASE_TINT = new THREE.Color("#7a5cff");
function baseTint(mat, strength = 0.55, height = 6) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTint = { value: BASE_TINT };
    shader.uniforms.uTintStrength = { value: strength };
    shader.uniforms.uTintHeight = { value: height };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vBaseY;")
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvec4 gwPos = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\ngwPos = instanceMatrix * gwPos;\n#endif\nvBaseY = (modelMatrix * gwPos).y;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vBaseY;\nuniform vec3 uTint;\nuniform float uTintStrength;\nuniform float uTintHeight;")
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\nfloat tintK = 1.0 - clamp(vBaseY / uTintHeight, 0.0, 1.0);\ntotalEmissiveRadiance += uTint * uTintStrength * tintK * tintK;",
      );
  };
  mat.customProgramCacheKey = () => `base-tint-${strength}-${height}`;
  return mat;
}
let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.45)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}
function groundGlow(size, color, opacity) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.03;
  m.renderOrder = 1;
  return m;
}

// Hand-built merged geometry: one mesh for all filler facades keeps draw calls low.
function builder() {
  return { p: [], n: [], u: [], i: [] };
}
function quad(g, a, b, c, d, nrm, uv) {
  const base = g.p.length / 3;
  for (const v of [a, b, c, d]) g.p.push(...v);
  for (let k = 0; k < 4; k++) g.n.push(...nrm);
  g.u.push(...uv);
  g.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
}
function boxSides(g, x, z, w, d, y0, h, v0) {
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y0 + h, v1 = v0 + h / 7;
  const uv = [0, v0, 1, v0, 1, v1, 0, v1];
  quad(g, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], uv);
  quad(g, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], uv);
  quad(g, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], uv);
  quad(g, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], uv);
}
function boxTop(g, x, z, w, d, y) {
  quad(g, [x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1]);
}
function toGeometry(g) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(g.p, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(g.n, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(g.u, 2));
  geo.setIndex(g.i);
  return geo;
}

export function createCity(host, { onSelect } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = "city-canvas";
  host.appendChild(renderer.domElement);

  const overlay = document.createElement("div");
  overlay.className = "city-labels";
  host.appendChild(overlay);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.bg);
  scene.fog = new THREE.FogExp2(0x060508, 0.0042);

  const camera = new THREE.PerspectiveCamera(26, 1, 1, 600);
  const target = new THREE.Vector3(0, 0, 0);
  // the city opens two "zoom out" steps back from the tight fit (two clicks of the − button)
  const DEFAULT_USER = 1 / (1.18 * 1.18);
  const view = { zoom: 1.6, goal: 1.6, fit: 1.6, user: DEFAULT_USER };
  const placeCamera = () => {
    const d = 150 / view.zoom;
    camera.position.set(target.x + d * 0.66, d * 0.64, target.z + d * 0.66);
    camera.lookAt(target);
  };

  scene.add(new THREE.AmbientLight(0x4a3f80, 0.35));
  const hemi = new THREE.HemisphereLight(0x9d8cff, 0x05040a, 0.35);
  scene.add(hemi);
  // lit faces toward the camera-left, violet sheen on the right, like the reference
  const key = new THREE.DirectionalLight(0xc9bcff, 2.4);
  key.position.set(10, 60, 80);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x8a64ff, 3.2);
  rim.position.set(90, 30, -20);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0x6a5cff, 0.5);
  fill.position.set(20, 10, 80);
  scene.add(rim);

  const gtex = groundTexture();
  gtex.repeat.set(120, 120);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(STEP * 240, STEP * 240),
    new THREE.MeshStandardMaterial({ map: gtex, color: 0xffffff, roughness: 0.85, metalness: 0.1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.32, 0.6);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let world = new THREE.Group();
  scene.add(world);
  let towers = new Map(); // id -> {group, body, cap, height, goal, mat, capMat, node}
  let routes = []; // {edge, mesh, mat, path:[Vector3], length, streaks:[]}
  let signature = "";
  let inst = null,
    denseLines = null,
    intro = reduceMotion ? 1 : 0,
    introStart = performance.now(),
    decor = null;
  let labels = [];
  let raf = 0,
    running = false,
    last = performance.now();
  const texCache = new Map();
  const tex = (seed, h, lit) => {
    const k = `${seed % 9}-${Math.round(h)}-${lit}`;
    if (!texCache.has(k)) {
      const t = windowTexture(seed % 9 + 1, lit);
      t.repeat.set(1, Math.max(1, h / 7));
      texCache.set(k, t);
    }
    return texCache.get(k);
  };

  const snap = (v) => Math.round(v / STEP) * STEP;
  function nodeXZ(p) {
    return [snap((p[0] - 390) * SCALE), snap((p[1] - 235) * SCALE)];
  }
  function streetPath(a, b) {
    // Manhattan route: along x first, then z, like a street grid.
    const pts = [new THREE.Vector3(a[0], 0.04, a[1])];
    if (a[0] !== b[0] && a[1] !== b[1]) pts.push(new THREE.Vector3(b[0], 0.04, a[1]));
    pts.push(new THREE.Vector3(b[0], 0.04, b[1]));
    return pts;
  }

  function dispose(obj) {
    obj.traverse((o) => {
      o.geometry?.dispose();
      // tower bodies carry an array of materials (walls, roof)
      for (const m of [o.material].flat()) if (m && !m.userData?.shared) m.dispose();
    });
  }

  const facadeMat = (seed, h, lit) =>
    baseTint(new THREE.MeshStandardMaterial({
      color: COLORS.facade,
      roughness: 0.78,
      metalness: 0.12,
      emissive: 0xffffff,
      emissiveMap: tex(seed, h, lit),
      emissiveIntensity: 0.75,
    }), 0.6, 7);

  function tower(x, z, w, d, h, seed, lit, glow) {
    const g = new THREE.Group();
    const mat = facadeMat(seed, h, lit);
    const roofMat = new THREE.MeshStandardMaterial({ color: COLORS.roof, roughness: 0.8, metalness: 0.1 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [mat, mat, roofMat, roofMat, mat, mat]);
    body.position.y = h / 2;
    g.add(body);
    // roof parapet + plant box
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.25, d * 0.82), roofMat);
    parapet.position.y = h + 0.12;
    g.add(parapet);
    let cap = null,
      capMat = null;
    if (glow) {
      capMat = new THREE.MeshStandardMaterial({
        color: 0x000000,
        emissive: glow.clone(),
        emissiveIntensity: 1.6,
        transparent: true,
        opacity: 0.92,
      });
      cap = new THREE.Mesh(new THREE.BoxGeometry(w * 0.5, 0.6, d * 0.5), capMat);
      cap.position.y = h + 0.55;
      g.add(cap);
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.8, 1.1, d * 0.8),
        new THREE.MeshStandardMaterial({ color: 0x9d8cff, transparent: true, opacity: 0.12, roughness: 0.1, metalness: 0.2 }),
      );
      glass.position.y = h + 0.6;
      g.add(glass);
    }
    g.position.set(x, 0, z);
    return { group: g, body, mat, cap, capMat, parapet };
  }

  function build(state, positions) {
    dispose(world);
    scene.remove(world);
    world = new THREE.Group();
    scene.add(world);
    towers = new Map();
    routes = [];
    const nodes = state.nodes,
      dense = nodes.length > 160;
    const pos = new Map();
    for (const n of nodes) {
      const p = positions.get(n.id);
      if (p) pos.set(n.id, nodeXZ(p));
    }
    // bounds -> camera target
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of pos.values()) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    target.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
    view.base = Math.max(maxX - minX, maxZ - minZ, 24);

    // streets (transmission lines)
    const occupied = new Set();
    const cellKey = (x, z) => `${Math.round(x / STEP)},${Math.round(z / STEP)}`;
    const lineGeoCache = new Map(),
      densePts = [];
    for (const e of state.edges) {
      const a = pos.get(e.from), b = pos.get(e.to);
      if (!a || !b) continue;
      const path = streetPath(a, b);
      if (dense) {
        // big grids: every line goes into one shared, vertex-coloured LineSegments
        const vStart = densePts.length / 3;
        let length = 0;
        for (let i = 1; i < path.length; i++) {
          densePts.push(path[i - 1].x, 0.05, path[i - 1].z, path[i].x, 0.05, path[i].z);
          length += path[i - 1].distanceTo(path[i]);
        }
        routes.push({ id: e.id, dense: true, vStart, vCount: densePts.length / 3 - vStart, path, length, streaks: [] });
        continue;
      }
      const group = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: COLORS.violet.clone(), transparent: true, opacity: 0.9 });
      let length = 0;
      for (let i = 1; i < path.length; i++) {
        const p0 = path[i - 1], p1 = path[i];
        const len = p0.distanceTo(p1);
        if (len < 0.01) continue;
        length += len;
        const geoKey = len.toFixed(2);
        if (!lineGeoCache.has(geoKey)) lineGeoCache.set(geoKey, new THREE.BoxGeometry(len, 0.06, dense ? 0.08 : 0.26));
        const seg = new THREE.Mesh(lineGeoCache.get(geoKey), mat);
        seg.position.copy(p0).lerp(p1, 0.5);
        seg.rotation.y = -Math.atan2(p1.z - p0.z, p1.x - p0.x);
        group.add(seg);
        // mark lattice cells along this street so filler buildings avoid it
        const steps = Math.ceil(len / STEP);
        for (let s = 0; s <= steps; s++) {
          const q = p0.clone().lerp(p1, s / Math.max(1, steps));
          occupied.add(cellKey(q.x, q.z));
        }
      }
      // junction pads at corners
      if (!dense)
        for (const p of path) {
          const pad = new THREE.Mesh(
            new THREE.BoxGeometry(0.6, 0.08, 0.6),
            new THREE.MeshBasicMaterial({ color: COLORS.lavender }),
          );
          pad.position.copy(p);
          group.add(pad);
        }
      world.add(group);
      const streaks = [];
      if (!dense) {
        const smat = new THREE.MeshBasicMaterial({ color: COLORS.white, transparent: true, opacity: 0.95 });
        for (let i = 0; i < 2; i++) {
          const s = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.2), smat);
          s.userData.offset = i / 2 + (e.capacityMW % 7) / 13;
          group.add(s);
          streaks.push(s);
        }
      }
      routes.push({ id: e.id, group, mat, path, length, streaks });
    }

    denseLines = null;
    if (densePts.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(densePts, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(densePts.length), 3));
      denseLines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 }));
      world.add(denseLines);
    }

    // grid nodes as towers
    const r = rng(nodes.length * 31 + state.edges.length);
    const maxMW = Math.max(1, ...nodes.map((n) => (n.type === "CONSUMER" ? n.demandMW : n.type === "SOURCE" ? n.baseMW / 6 : 0)));
    // Large benchmark grids: two instanced meshes (bodies, caps) instead of one mesh per node.
    inst = null;
    if (dense) {
      const count = nodes.filter((n) => n.type !== "JUNCTION" && pos.has(n.id)).length;
      const bodyGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
      const capGeo = new THREE.BoxGeometry(1, 0.5, 1).translate(0, 0.25, 0);
      inst = {
        ids: [],
        bodies: new THREE.InstancedMesh(bodyGeo, baseTint(new THREE.MeshStandardMaterial({ color: COLORS.facade, roughness: 0.78, metalness: 0.12, emissive: 0x2a2250, emissiveIntensity: 0.5 }), 0.6, 4), count),
        caps: new THREE.InstancedMesh(capGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), count),
      };
      world.add(inst.bodies, inst.caps);
    }
    for (const n of nodes) {
      const p = pos.get(n.id);
      if (!p) continue;
      occupied.add(cellKey(p[0], p[1]));
      const feeder = n.type === "JUNCTION" && /^J/.test(n.id);
      if (dense && n.type === "JUNCTION") continue;
      let h, w;
      if (n.type === "SOURCE") { h = 26; w = 3; }
      else if (n.type === "CONSUMER") { h = 9 + (n.demandMW / maxMW) * 17; w = 2.4; }
      else if (feeder) { h = 2.2; w = 1.2; }
      else { h = 11 + r() * 5; w = 2.1; }
      if (dense) {
        w *= 0.6;
        h *= 0.6;
        const k = inst.ids.length;
        inst.ids.push(n.id);
        inst.caps.setColorAt(k, COLORS.lavender);
        towers.set(n.id, { dense: true, index: k, w, height: h, goal: h, node: n, delay: r() * 0.6, group: { position: new THREE.Vector3(p[0], 0, p[1]) } });
        continue;
      }
      const t = tower(p[0], p[1], w, w, h, Math.floor(r() * 1e6), feeder ? 0.05 : 0.14, feeder ? null : COLORS.lavender);
      t.height = h;
      t.goal = h;
      t.node = n;
      t.body.userData.nodeId = n.id;
      t.delay = r() * 0.6;
      if (!feeder) {
        t.pool = groundGlow(w * 4.2, COLORS.violet.clone(), 0.55);
        t.pool.position.x = p[0];
        t.pool.position.z = p[1];
        world.add(t.pool);
      }
      world.add(t.group);
      towers.set(n.id, t);
    }

    const cityGlow = groundGlow(view.base * 1.9, new THREE.Color("#3b2b8f"), 0.5);
    cityGlow.position.set(target.x, 0.015, target.z);
    world.add(cityGlow);
    // faint street lattice every three cells: the city grid the power lines run on
    {
      const span = Math.ceil(view.base / STEP / 2) + 8, pts = [];
      for (let i = -span; i <= span; i += 3) {
        const x = target.x + i * STEP + STEP / 2, z = target.z + i * STEP + STEP / 2;
        pts.push(x, 0.02, target.z - span * STEP, x, 0.02, target.z + span * STEP);
        pts.push(target.x - span * STEP, 0.02, z, target.x + span * STEP, 0.02, z);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      world.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x6a55d8, transparent: true, opacity: 0.32 })));
    }
    // filler city blocks (decor), merged into a few meshes; skipped on dense grids
    decor = null;
    if (!dense) {
      const facades = [builder(), builder(), builder()],
        roofs = builder(),
        capsLav = builder(),
        capsPink = builder();
      const nodeCells = [...pos.values()];
      const span = Math.ceil(view.base / STEP / 2) + 2;
      for (let i = -span; i <= span; i++)
        for (let j = -span; j <= span; j++) {
          const x = target.x + i * STEP, z = target.z + j * STEP;
          if (occupied.has(cellKey(x, z)) || (i + 300) % 3 === 0 || (j + 300) % 3 === 0 || r() < 0.5) continue;
          if (nodeCells.some(([px, pz]) => Math.abs(px - x) < STEP * 1.1 && Math.abs(pz - z) < STEP * 1.1)) continue;
          const dist = Math.hypot(i, j) / span;
          const h = 1.4 + r() * r() * 9 * (1.1 - dist * 0.5);
          const w = STEP * (0.62 + r() * 0.28), d = STEP * (0.62 + r() * 0.28);
          const cx = x, cz = z;
          boxSides(facades[Math.floor(r() * 3)], cx, cz, w, d, 0, h, r() * 30);
          boxTop(roofs, cx, cz, w, d, h);
          // parapet ring and rooftop plant box
          boxSides(roofs, cx, cz, w * 0.8, d * 0.8, h, 0.22, 0);
          boxTop(roofs, cx, cz, w * 0.8, d * 0.8, h + 0.22);
          if (r() < 0.07) {
            const cap = r() < 0.3 ? capsPink : capsLav;
            boxSides(cap, cx, cz, w * 0.55, d * 0.55, h + 0.22, 0.6, 0);
            boxTop(cap, cx, cz, w * 0.55, d * 0.55, h + 0.82);
          }
        }
      decor = new THREE.Group();
      facades.forEach((g, k) => {
        const t = windowTexture(k * 17 + 3, [0.05, 0.08, 0.12][k]);
        decor.add(new THREE.Mesh(toGeometry(g), baseTint(new THREE.MeshStandardMaterial({ color: COLORS.facade, roughness: 0.78, metalness: 0.12, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.7 }), 0.38, 3.6)));
      });
      decor.add(new THREE.Mesh(toGeometry(roofs), new THREE.MeshStandardMaterial({ color: COLORS.roof, roughness: 0.8, metalness: 0.1 })));
      decor.add(new THREE.Mesh(toGeometry(capsLav), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: COLORS.lavender, emissiveIntensity: 0.9 })));
      decor.add(new THREE.Mesh(toGeometry(capsPink), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: COLORS.pink, emissiveIntensity: 0.9 })));
      world.add(decor);
    }
    intro = reduceMotion ? 1 : 0;
    introStart = performance.now();
  }

  function applyState(state) {
    const maxMW = Math.max(1, ...state.nodes.map((n) => (n.type === "CONSUMER" ? n.demandMW : 0)));
    for (const n of state.nodes) {
      const t = towers.get(n.id);
      if (!t) continue;
      t.node = n;
      const out = n.failed || n.status === "DISCONNECTED";
      const limited = n.status === "LIMITED";
      if (n.type === "CONSUMER") t.goal = (9 + (n.demandMW / maxMW) * 17) * (t.dense ? 0.6 : 1);
      if (t.dense) {
        inst.caps.setColorAt(t.index, n.failed ? COLORS.pink : out ? COLORS.red : limited ? COLORS.lime : COLORS.lavender);
        inst.caps.instanceColor.needsUpdate = true;
        continue;
      }
      // a building without power goes dark; a limited one dims
      t.mat.emissiveIntensity = out ? 0.05 : limited ? 0.4 : 0.75;
      if (t.pool) {
        t.pool.material.color.copy(n.failed ? COLORS.pink : out ? COLORS.red : limited ? COLORS.lime : COLORS.violet);
        t.pool.material.opacity = out ? 0.35 : limited ? 0.4 : 0.55;
      }
      if (t.capMat) {
        t.capMat.emissive.copy(n.failed ? COLORS.pink : out ? COLORS.red : limited ? COLORS.lime : COLORS.lavender);
        t.capMat.emissiveIntensity = out && !n.failed ? 0.5 : 1.1;
      }
    }
    const byId = new Map(state.edges.map((e) => [e.id, e]));
    for (const r of routes) {
      const e = byId.get(r.id);
      if (!e) continue;
      r.edge = e;
      const util = Math.min(1, Math.abs(e.flowMW) / Math.max(1, e.capacityMW));
      const live = e.active && Math.abs(e.flowMW) > 1e-6;
      if (r.dense) {
        const c = !e.active ? COLORS.red : live ? COLORS.violet.clone().lerp(COLORS.white, util * 0.55) : COLORS.violetDim;
        const col = denseLines.geometry.attributes.color;
        for (let v = r.vStart; v < r.vStart + r.vCount; v++) col.setXYZ(v, c.r, c.g, c.b);
        col.needsUpdate = true;
        r.speed = 0;
        continue;
      }
      r.mat.color.copy(!e.active ? COLORS.red : live ? COLORS.violet.clone().lerp(COLORS.white, util * 0.55) : COLORS.violetDim);
      r.mat.opacity = !e.active ? 0.55 : live ? 0.95 : 0.6;
      r.speed = live ? 0.08 + util * 0.22 : 0;
      r.dir = e.flowMW >= 0 ? 1 : -1;
      for (const s of r.streaks) s.visible = live && !reduceMotion;
    }
  }

  function pointOn(r, t) {
    let d = t * r.length;
    for (let i = 1; i < r.path.length; i++) {
      const a = r.path[i - 1], b = r.path[i], len = a.distanceTo(b);
      if (d <= len || i === r.path.length - 1) {
        const p = a.clone().lerp(b, Math.min(1, d / Math.max(len, 1e-6)));
        return { p, angle: -Math.atan2(b.z - a.z, b.x - a.x) };
      }
      d -= len;
    }
    return { p: r.path[0].clone(), angle: 0 };
  }

  // ---------- HTML labels pinned to towers ----------
  let labelHtml = "", nameHtml = "", names = [];
  const nameLayer = document.createElement("div");
  nameLayer.className = "city-names";
  overlay.before(nameLayer);
  function setLabels(list) {
    labels = list;
    const html = list
      .map(
        (l, i) =>
          `<div class="city-marker ${l.tone}" data-i="${i}"><i></i></div><svg class="city-leader" data-i="${i}"><line x1="0" y1="0" x2="0" y2="0"/></svg><button class="city-label ${l.tone}" data-node="${l.id}" data-i="${i}"><span class="city-label-title">${l.icon}${l.title}</span><span class="city-label-sub">${l.sub}</span></button>`,
      )
      .join("");
    // rebuild only when something changed, so labels don't fade out and back in every refresh
    if (html !== labelHtml) overlay.innerHTML = labelHtml = html;
  }
  // Small name tags for every building (eye toggle). Placed after the status labels,
  // stacked upward when they would touch anything, and hidden if no clear spot exists.
  function setNames(list) {
    names = list;
    const html = list.map((n, i) => `<svg class="city-stem" data-n="${i}"><line/></svg><button class="city-name ${n.tone}" data-node="${n.id}" data-n="${i}" title="${n.title}"><i></i>${n.title}</button>`).join("");
    if (html === nameHtml) return;
    nameLayer.innerHTML = nameHtml = html;
    names.forEach((n, i) => {
      const b = nameLayer.querySelector(`.city-name[data-n="${i}"]`);
      n.el = b;
      n.stem = nameLayer.querySelector(`.city-stem[data-n="${i}"]`);
      n.w = b.offsetWidth;
      n.h = b.offsetHeight;
    });
  }
  document.fonts?.ready.then(() => names.forEach((n) => n.el && ((n.w = n.el.offsetWidth), (n.h = n.el.offsetHeight))));
  function placeNames(placed, w, h) {
    for (const n of names) {
      const t = towers.get(n.id);
      if (!t || !n.el) continue;
      if (!n.w) (n.w = n.el.offsetWidth), (n.h = n.el.offsetHeight);
      tmp.set(t.group.position.x, t.height * Math.min(1, intro * 1.2), t.group.position.z).project(camera);
      const x = (tmp.x * 0.5 + 0.5) * w, y = (-tmp.y * 0.5 + 0.5) * h;
      let spot = null;
      if (tmp.z < 1 && x > 12 && x < w - 12 && y > 150 && y < h - 290) {
        const hits = (r, pad) => placed.some((o) => r.x < o.x + o.w + pad && r.x + r.w + pad > o.x && r.y < o.y + o.h + pad && r.y + r.h + pad > o.y);
        // try straight above the roof first, then beside it, climbing a row at a time
        search: for (let level = 0; level < 7; level++) {
          const rise = level * (n.h + 6);
          const candidates = [
            { x: x - n.w / 2, y: y - 10 - n.h - rise, ax: x, ay: 0 },
            { x: x + 14, y: y - n.h / 2 - rise, ax: 0, ay: 0.5 },
            { x: x - 14 - n.w, y: y - n.h / 2 - rise, ax: 1, ay: 0.5 },
          ];
          for (const c of candidates) {
            const lx = Math.max(12, Math.min(w - 12 - n.w, c.x)), ly = c.y;
            if (ly < 140 || ly + n.h > h - 290) continue;
            const tag = { x: lx, y: ly, w: n.w, h: n.h };
            // where the thin line meets the tag: bottom centre (above) or the near side (beside)
            const ex = c.ay === 0 ? Math.max(lx + 8, Math.min(lx + n.w - 8, x)) : lx + c.ax * n.w,
              ey = c.ay === 0 ? ly + n.h : ly + n.h / 2;
            const line = { x: Math.min(x, ex), y: Math.min(y, ey), w: Math.max(2, Math.abs(ex - x)), h: Math.max(2, Math.abs(ey - y)) };
            if (hits(tag, 5) || hits(line, 1)) continue;
            spot = { tag, line, ex, ey };
            break search;
          }
        }
      }
      const show = !!spot && intro > 0.85;
      n.el.style.opacity = n.stem.style.opacity = show ? 1 : 0;
      n.el.style.pointerEvents = show ? "auto" : "none";
      if (!spot) continue;
      placed.push(spot.tag, spot.line);
      n.el.style.transform = `translate(${spot.tag.x}px, ${spot.tag.y}px)`;
      const lx = Math.min(x, spot.ex), ly = Math.min(y, spot.ey);
      n.stem.style.transform = `translate(${lx}px, ${ly}px)`;
      n.stem.setAttribute("width", Math.abs(spot.ex - x) + 2);
      n.stem.setAttribute("height", Math.abs(spot.ey - y) + 2);
      const ln = n.stem.firstChild;
      ln.setAttribute("x1", x - lx + 1);
      ln.setAttribute("y1", y - ly + 1);
      ln.setAttribute("x2", spot.ex - lx + 1);
      ln.setAttribute("y2", spot.ey - ly + 1);
    }
  }
  const tmp = new THREE.Vector3(),
    m4 = new THREE.Matrix4();
  function placeLabels() {
    const w = host.clientWidth, h = host.clientHeight;
    const placed = [];
    labels.forEach((l, i) => {
      const t = towers.get(l.id);
      const m = overlay.querySelector(`.city-marker[data-i="${i}"]`),
        b = overlay.querySelector(`.city-label[data-i="${i}"]`),
        s = overlay.querySelector(`.city-leader[data-i="${i}"]`);
      if (!t || !m || !b) return;
      tmp.set(t.group.position.x, t.height * Math.min(1, intro * 1.2) * 0.72, t.group.position.z).project(camera);
      const x = (tmp.x * 0.5 + 0.5) * w, y = (-tmp.y * 0.5 + 0.5) * h;
      const visible = tmp.z < 1 && x > 20 && x < w - 20 && y > 130 && y < h - 300;
      const left = x + 56 + b.offsetWidth > w - 12;
      const lx = left ? x - 56 - b.offsetWidth : x + 56;
      let ly = Math.max(140, Math.min(h - 360, y - 34));
      // keep glass labels from stacking on each other
      for (let pass = 0; pass < 4; pass++)
        for (const o of placed)
          if (lx < o.x + o.w + 8 && lx + b.offsetWidth + 8 > o.x && ly < o.y + o.h + 8 && ly + b.offsetHeight + 8 > o.y)
            ly = o.y + o.h + 10;
      placed.push({ x: lx, y: ly, w: b.offsetWidth, h: b.offsetHeight });
      if (visible) placed.push({ x: x - 9, y: y - 9, w: 18, h: 18 });
      m.style.transform = `translate(${x}px, ${y}px)`;
      b.style.transform = `translate(${lx}px, ${ly}px)`;
      const bx = left ? lx + b.offsetWidth : lx, by = ly + b.offsetHeight / 2;
      s.style.transform = `translate(${Math.min(x, bx)}px, ${Math.min(y, by)}px)`;
      s.setAttribute("width", Math.abs(bx - x) + 2);
      s.setAttribute("height", Math.abs(by - y) + 2);
      const line = s.firstChild;
      line.setAttribute("x1", x <= bx ? 1 : Math.abs(bx - x) + 1);
      line.setAttribute("y1", y <= by ? 1 : Math.abs(by - y) + 1);
      line.setAttribute("x2", x <= bx ? Math.abs(bx - x) + 1 : 1);
      line.setAttribute("y2", y <= by ? Math.abs(by - y) + 1 : 1);
      for (const el of [m, b, s]) el.style.opacity = visible && intro > 0.85 ? 1 : 0;
    });
    placeNames(placed, w, h);
  }

  // ---------- frame loop ----------
  function frame() {
    raf = requestAnimationFrame(frame);
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (intro < 1) intro = Math.max(0, Math.min(1, (now - introStart) / 1800));
    view.zoom += (view.goal - view.zoom) * Math.min(1, dt * 8);
    placeCamera();
    scene.fog.density = 0.5 / camera.position.distanceTo(target);
    for (const t of towers.values()) {
      t.height += (t.goal - t.height) * Math.min(1, dt * 4);
      const k = Math.max(0, Math.min(1, (intro - t.delay * 0.45) / 0.55));
      const e = 1 - Math.pow(1 - k, 3);
      if (t.dense) {
        const pp = t.group.position, hh = Math.max(0.001, t.height * e);
        m4.makeScale(t.w, hh, t.w).setPosition(pp.x, 0, pp.z);
        inst.bodies.setMatrixAt(t.index, m4);
        m4.makeScale(t.w * 0.6, e > 0.01 ? 1 : 0.001, t.w * 0.6).setPosition(pp.x, hh, pp.z);
        inst.caps.setMatrixAt(t.index, m4);
        continue;
      }
      t.group.scale.y = Math.max(0.001, e * (t.height / (t.body.geometry.parameters.height || 1)));
      t.group.visible = e > 0.001;
    }
    if (inst) {
      inst.bodies.instanceMatrix.needsUpdate = true;
      inst.caps.instanceMatrix.needsUpdate = true;
    }
    if (decor) {
      const k = Math.max(0, Math.min(1, (intro - 0.1) / 0.8));
      decor.scale.y = Math.max(0.001, 1 - Math.pow(1 - k, 3));
    }
    for (const r of routes) {
      if (r.dense) continue;
      r.mat.opacity = Math.min(r.mat.opacity, 0.05 + intro);
      if (!r.speed) continue;
      for (const s of r.streaks) {
        s.userData.offset = (s.userData.offset + (r.dir * r.speed * dt * 30) / Math.max(4, r.length) + 1) % 1;
        const { p, angle } = pointOn(r, s.userData.offset);
        s.position.copy(p);
        s.position.y = 0.09;
        s.rotation.y = angle;
      }
    }
    composer.render();
    placeLabels();
  }

  // Closest zoom that keeps every real grid node inside the open part of the
  // hero (clear of the bottom cards), so status labels always have a tower to point at.
  const fitPoint = new THREE.Vector3();
  function fit() {
    const pts = [...towers.values()].filter((t) => !t.decor).map((t) => t.group.position);
    if (!pts.length) return;
    const keep = view.zoom;
    let lo = 0.4, hi = 4;
    for (let it = 0; it < 20; it++) {
      const mid = (lo + hi) / 2;
      view.zoom = mid;
      placeCamera();
      camera.updateMatrixWorld();
      const ok = pts.every((p) => {
        fitPoint.set(p.x, 0, p.z).project(camera);
        return Math.abs(fitPoint.x) < 0.9 && fitPoint.y > -0.34 && fitPoint.y < 0.52;
      });
      if (ok) lo = mid;
      else hi = mid;
    }
    view.fit = lo;
    view.goal = lo * view.user;
    view.zoom = keep;
  }
  function resize() {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloom.resolution.set(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fit();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(host);

  // ---------- picking ----------
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  function pick() {
    const meshes = [...towers.values()].filter((t) => t.body).map((t) => t.body);
    if (inst) meshes.push(inst.bodies);
    const hit = ray.intersectObjects(meshes)[0];
    if (!hit) return null;
    return hit.object === inst?.bodies ? inst.ids[hit.instanceId] : hit.object.userData.nodeId;
  }
  let down = null;
  renderer.domElement.addEventListener("pointerdown", (e) => (down = [e.clientX, e.clientY]));
  renderer.domElement.addEventListener("pointerup", (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hit = pick();
    if (hit) onSelect?.(hit);
  });
  renderer.domElement.addEventListener("pointermove", (e) => {
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    renderer.domElement.style.cursor = pick() ? "pointer" : "default";
  });

  return {
    update(state, positions, nextLabels, nextNames = []) {
      const sig = `${state.dataset}|${state.nodes.map((n) => n.id).join(",")}|${state.edges.length}`;
      if (sig !== signature) {
        signature = sig;
        build(state, positions);
        resize();
        view.zoom = view.goal; // no zoom-in effect: start at the fitted view
      }
      applyState(state);
      setLabels(nextLabels);
      setNames(nextNames);
    },
    zoom(f) {
      view.user = Math.max(0.6, Math.min(2.5, view.user * f));
      view.goal = view.fit * view.user;
    },
    recenter() {
      view.user = DEFAULT_USER;
      view.goal = view.fit;
    },
    show(on) {
      if (on && !running) {
        running = true;
        last = performance.now();
        resize();
        raf = requestAnimationFrame(frame);
      } else if (!on && running) {
        running = false;
        cancelAnimationFrame(raf);
      }
    },
  };
}
