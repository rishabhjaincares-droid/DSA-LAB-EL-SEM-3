/*
 * Counter, Hold Button and Status Mark: framework-free ports of React Bits components.
 * Originals: https://www.reactbits.dev/components/counter
 *            https://www.reactbits.dev/micro/hold-button
 *            https://www.reactbits.dev/micro/status-mark
 *
 * MIT + Commons Clause License Condition v1.0
 * Copyright (c) 2026 David Haz
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, and distribute the Software as part of an
 * application, website, or product, subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 * Commons Clause Restriction: you may use this Software, including for any
 * commercial purpose, so long as you do not sell, sublicense, or redistribute the
 * components themselves, whether alone, in a bundle, or as a ported version.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.
 *
 * Port notes: React state and effects are replaced by small imperative objects that
 * own one persistent element each, so the dashboard can re-render its HTML every
 * second and move the same element back in (animations keep running). Status Mark's
 * `motion` springs are replaced by a tiny requestAnimationFrame tween with the same
 * durations and easing curve.
 */

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const clamp01 = (value) => clamp(value, 0, 1);
const h = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
};
let uid = 0;

/* ------------------------------------------------------------------ Counter */

const TAU = Math.PI * 2;
const NUMERIC = new Set(["integer", "group", "decimal", "fraction"]);
const MASK =
  "linear-gradient(to bottom, rgba(0, 0, 0, 0) 0, rgba(0, 0, 0, 0.0355) calc(var(--counter-fade, 0em) * 0.1667), rgba(0, 0, 0, 0.2099) calc(var(--counter-fade, 0em) * 0.3333), rgba(0, 0, 0, 0.5) calc(var(--counter-fade, 0em) * 0.5), rgba(0, 0, 0, 0.7901) calc(var(--counter-fade, 0em) * 0.6667), rgba(0, 0, 0, 0.9645) calc(var(--counter-fade, 0em) * 0.8333), #000 var(--counter-fade, 0em), #000 calc(100% - var(--counter-fade, 0em)), rgba(0, 0, 0, 0.9645) calc(100% - var(--counter-fade, 0em) * 0.8333), rgba(0, 0, 0, 0.7901) calc(100% - var(--counter-fade, 0em) * 0.6667), rgba(0, 0, 0, 0.5) calc(100% - var(--counter-fade, 0em) * 0.5), rgba(0, 0, 0, 0.2099) calc(100% - var(--counter-fade, 0em) * 0.3333), rgba(0, 0, 0, 0.0355) calc(100% - var(--counter-fade, 0em) * 0.1667), rgba(0, 0, 0, 0) 100%)";
const mod = (value, base) => ((value % base) + base) % base;
const wrap = (offset) => mod(offset + 5, 10) - 5;
const stepBetween = (from, to, direction) => {
  const up = mod(to - from, 10);
  if (direction === "up") return up;
  if (direction === "down") return up === 0 ? 0 : up - 10;
  return up > 5 ? up - 10 : up;
};
const createFormatter = (locale, options) => {
  try {
    return new Intl.NumberFormat(locale, options);
  } catch {
    return new Intl.NumberFormat("en-US");
  }
};
const digitsFor = (formatter) => {
  const { locale, numberingSystem } = formatter.resolvedOptions();
  const plain = createFormatter(locale, { numberingSystem, useGrouping: false });
  return Array.from({ length: 10 }, (_, digit) => plain.format(digit));
};
const slotsFor = (formatter, digits, value) => {
  const parts = formatter.formatToParts(value);
  let first = -1, last = -1, place = 0;
  parts.forEach((part, index) => {
    if (!NUMERIC.has(part.type)) return;
    if (first < 0) first = index;
    last = index;
    if (part.type === "integer") place += [...part.value].length;
  });
  let fraction = 0;
  const counts = {}, slots = [];
  parts.forEach((part, index) => {
    if (part.type === "integer" || part.type === "fraction") {
      [...part.value].forEach((char) => {
        const digit = Math.max(0, digits.indexOf(char));
        if (part.type === "integer") {
          place -= 1;
          slots.push({ key: `i${place}`, kind: "digit", digit, text: "", rank: -2 * place });
        } else {
          slots.push({ key: `f${fraction}`, kind: "digit", digit, text: "", rank: 1 + fraction });
          fraction += 1;
        }
      });
    } else if (part.type === "group") {
      slots.push({ key: `g${place}`, kind: "symbol", digit: 0, text: part.value, rank: 1 - 2 * place });
    } else if (part.type === "decimal") {
      slots.push({ key: "d", kind: "symbol", digit: 0, text: part.value, rank: 0.5 });
    } else {
      const before = first < 0 || index < first;
      const name = `${before ? "p" : "s"}-${part.type}`;
      counts[name] = (counts[name] || 0) + 1;
      slots.push({ key: `${name}-${counts[name]}`, kind: "symbol", digit: 0, text: part.value, rank: before ? -10000 - (first - index) : 10000 + (index - last) });
    }
  });
  return slots;
};

/** Odometer number. Returns { el, set(value) }; `el` can be moved between renders. */
export function createCounter({
  value = 0,
  locale = "en-US",
  format = {},
  direction = "auto",
  duration = 0.7,
  bounce = 0.2,
  stagger = 0.04,
  motionBlur = true,
  intro = true,
  fade = 0.3,
  tabular = true,
} = {}) {
  const s = { direction, duration: Math.max(0.05, duration), bounce: clamp(bounce, 0, 0.9), stagger: Math.max(0, stagger), motionBlur, tabular };
  const formatter = createFormatter(locale, format);
  const digits = digitsFor(formatter);
  const blurId = `counter-blur-${++uid}`;
  const root = h("span", "counter");
  if (tabular) root.style.fontVariantNumeric = "tabular-nums";
  root.style.setProperty("--counter-fade", `${Math.max(0, fade)}em`);
  const sr = h("span", "counter__sr");
  const row = h("span", "counter__row");
  row.setAttribute("aria-hidden", "true");
  const measureRow = h("span", "counter__measure");
  measureRow.setAttribute("aria-hidden", "true");
  digits.forEach((char) => measureRow.append(h("span", "", char)));
  root.append(sr, row, measureRow);

  const e = { items: new Map(), raf: 0, last: 0, value: 0, widths: [], em: 16 };

  const makeItem = (slot, position, shown) => {
    const item = { kind: slot.kind, rank: slot.rank, pos: position, vel: 0, target: position, shown, shownVel: 0, shownTarget: shown, wait: 0, exiting: false, natural: 0, el: null, numerals: null, strip: null, blur: null, sizer: null, blurred: false };
    if (slot.kind === "digit") {
      const el = h("span", "counter__digit");
      item.sizer = h("span", "counter__sizer", digits[slot.digit]);
      const win = h("span", "counter__window");
      win.style.maskImage = MASK;
      win.style.webkitMaskImage = MASK;
      const strip = h("span", "counter__strip");
      item.numerals = digits.map((char, n) => {
        const numeral = h("span", "counter__numeral", char);
        numeral.style.transform = `translateY(${wrap(n - position) * 100}%)`;
        strip.append(numeral);
        return numeral;
      });
      win.append(strip);
      el.append(item.sizer, win);
      if (motionBlur) {
        const id = `${blurId}-${slot.key}`;
        const svgNS = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(svgNS, "svg");
        svg.setAttribute("class", "counter__blur");
        svg.setAttribute("aria-hidden", "true");
        const filter = document.createElementNS(svgNS, "filter");
        Object.entries({ id, x: "-10%", y: "-50%", width: "120%", height: "200%", "color-interpolation-filters": "sRGB" }).forEach(([k, v]) => filter.setAttribute(k, v));
        const blur = document.createElementNS(svgNS, "feGaussianBlur");
        blur.setAttribute("stdDeviation", "0 0");
        filter.append(blur);
        svg.append(filter);
        el.append(svg);
        item.blur = blur;
        item.filter = id;
      }
      item.strip = strip;
      item.el = el;
    } else {
      const el = h("span", "counter__symbol");
      el.append(h("span", "counter__symbol-text", slot.text));
      item.el = el;
    }
    return item;
  };

  const paint = (item) => {
    const el = item.el;
    const shown = clamp(item.shown, 0, 1);
    const resting = item.pos === item.target && item.vel === 0;
    if (item.kind === "digit") {
      item.numerals.forEach((numeral, n) => {
        numeral.style.transform = `translateY(${(wrap(n - item.pos) * 100).toFixed(3)}%)`;
      });
      if (shown >= 1 && (s.tabular || resting)) el.style.width = "";
      else {
        const at = mod(item.pos, 10), low = Math.floor(at);
        const from = e.widths[low % 10] ?? 0, to = e.widths[(low + 1) % 10] ?? from;
        el.style.width = `${((from + (to - from) * (at - low)) * shown).toFixed(2)}px`;
      }
      if (item.blur) {
        const radius = s.motionBlur ? clamp((Math.abs(item.vel) - 3) * 0.006, 0, 0.09) * e.em : 0;
        if (radius > 0.25) {
          item.blur.setAttribute("stdDeviation", `0 ${radius.toFixed(2)}`);
          if (!item.blurred) {
            item.strip.style.filter = `url(#${item.filter})`;
            item.blurred = true;
          }
        } else if (item.blurred) {
          item.strip.style.filter = "";
          item.blurred = false;
        }
      }
    } else {
      el.style.width = shown >= 1 ? "" : `${(item.natural * shown).toFixed(2)}px`;
    }
    if (shown >= 1) el.style.removeProperty("--counter-shown");
    else el.style.setProperty("--counter-shown", shown.toFixed(3));
  };

  const frame = (now) => {
    e.raf = 0;
    // the original caps a frame at 1/20 s; on a slow frame rate (software WebGL) that
    // stretches a roll over many seconds, so allow up to 0.25 s (still sub-stepped at 240 Hz)
    const elapsed = clamp((now - e.last) / 1000, 0, 0.25);
    e.last = now;
    const reduced = reducedMotion();
    const omega = TAU / s.duration, zeta = 1 - s.bounce, presence = TAU / (s.duration * 0.85);
    let busy = false;
    for (const [key, item] of e.items) {
      if (reduced) {
        item.wait = 0;
        item.pos = item.target;
        item.vel = 0;
        item.shown = item.shownTarget;
        item.shownVel = 0;
      } else {
        let left = elapsed;
        if (item.wait > 0) {
          const used = Math.min(item.wait, left);
          item.wait -= used;
          left -= used;
        }
        if (left > 0) {
          const steps = Math.ceil(left * 240), dt = left / steps;
          for (let i = 0; i < steps; i++) {
            item.vel += (-omega * omega * (item.pos - item.target) - 2 * zeta * omega * item.vel) * dt;
            item.pos += item.vel * dt;
            item.shownVel += (-presence * presence * (item.shown - item.shownTarget) - 2 * presence * item.shownVel) * dt;
            item.shown += item.shownVel * dt;
          }
        }
      }
      const settled = item.wait <= 0 && Math.abs(item.pos - item.target) < 0.002 && Math.abs(item.vel) < 0.02 && Math.abs(item.shown - item.shownTarget) < 0.002 && Math.abs(item.shownVel) < 0.02;
      if (settled) {
        item.target = mod(Math.round(item.target), 10);
        item.pos = item.target;
        item.vel = 0;
        item.shown = item.shownTarget;
        item.shownVel = 0;
        if (item.exiting) {
          item.el.remove();
          e.items.delete(key);
          continue;
        }
      } else busy = true;
      paint(item);
    }
    if (busy) e.raf = requestAnimationFrame(frame);
  };
  const kick = () => {
    if (e.raf) return;
    e.last = performance.now();
    e.raf = requestAnimationFrame(frame);
  };
  const order = () => {
    [...e.items.values()].sort((a, b) => a.rank - b.rank).forEach((item) => row.append(item.el));
  };

  const set = (raw) => {
    const amount = Object.is(Number(raw), -0) ? 0 : Number(raw);
    if (!Number.isFinite(amount) || amount === e.value) return;
    const previous = e.value;
    e.value = amount;
    sr.textContent = formatter.format(amount);
    const trend = s.direction !== "auto" ? s.direction : Math.abs(amount) > Math.abs(previous) ? "up" : Math.abs(amount) < Math.abs(previous) ? "down" : "shortest";
    const slots = slotsFor(formatter, digits, amount);
    const next = new Set(slots.map((slot) => slot.key));
    const moving = [];
    for (const slot of slots) {
      let item = e.items.get(slot.key);
      if (!item || item.kind !== slot.kind) {
        item?.el.remove();
        item = makeItem(slot, 0, 0);
        e.items.set(slot.key, item);
      }
      item.exiting = false;
      item.shownTarget = 1;
      item.rank = slot.rank;
      if (slot.kind !== "digit") {
        item.el.firstElementChild.textContent = slot.text;
        continue;
      }
      item.sizer.textContent = digits[slot.digit];
      const step = stepBetween(mod(Math.round(item.target), 10), slot.digit, trend);
      if (step !== 0 || item.shown < 1) {
        item.target += step;
        moving.push(item);
      }
    }
    for (const [key, item] of e.items) {
      if (next.has(key) || item.exiting) continue;
      item.exiting = true;
      item.shownTarget = 0;
      if (item.kind !== "digit") continue;
      item.target += stepBetween(mod(Math.round(item.target), 10), 0, trend);
      moving.push(item);
    }
    moving.sort((a, b) => b.rank - a.rank).forEach((item, n) => (item.wait = n * s.stagger));
    for (const [key, item] of e.items) {
      if (item.kind !== "symbol" || key[0] !== "g") continue;
      const owner = e.items.get(`i${key.slice(1)}`);
      if (owner && (owner.shown < 1 || owner.shownTarget < 1)) item.wait = owner.wait;
    }
    order();
    for (const item of e.items.values()) {
      if (item.kind === "symbol" && (item.shown < 1 || item.shownTarget < 1)) item.natural = item.el.firstElementChild.getBoundingClientRect().width;
      paint(item);
    }
    kick();
  };

  // first value: digits sit at rest, then spin once when the number first scrolls into view
  const initial = Number(value) || 0;
  e.value = initial;
  sr.textContent = formatter.format(initial);
  for (const slot of slotsFor(formatter, digits, initial)) e.items.set(slot.key, makeItem(slot, slot.kind === "digit" ? slot.digit : 0, 1));
  order();
  e.items.forEach(paint);

  const measure = () => {
    e.widths = [...measureRow.children].map((child) => child.getBoundingClientRect().width);
    e.em = parseFloat(getComputedStyle(root).fontSize) || 16;
  };
  new ResizeObserver(measure).observe(measureRow);
  document.fonts?.ready?.then(measure).catch(() => {});
  if (intro && !reducedMotion()) {
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      const turn = s.direction === "down" ? -10 : 10;
      [...e.items.values()]
        .filter((item) => item.kind === "digit" && !item.exiting)
        .sort((a, b) => a.rank - b.rank)
        .forEach((item, n) => {
          item.target += turn;
          item.wait = n * s.stagger;
        });
      kick();
    }, { threshold: 0.5 });
    observer.observe(root);
  }
  return { el: root, set };
}

/* -------------------------------------------------------------- Hold Button */

const TAP_MS = 250;
const HIT_PAD = 10;
const LINEAR = (t) => t;
const EASE_OUT = (t) => 1 - Math.pow(1 - t, 3);

/** Press-and-hold confirm button. Returns the <button>. */
export function createHoldButton({
  label = "Hold to delete",
  doneLabel = "Deleted",
  icon = "",
  doneIcon = "",
  backgroundColor = "#27272a",
  fillColor = "#dc3745",
  textColor = "#f5f5f5",
  fillTextColor = "#ffffff",
  size = "md",
  radius = 14,
  fillDirection = "right",
  holdTime = 2000,
  releaseTime = 200,
  pressScale = 0.97,
  wave = true,
  waveAmplitude = 6,
  glow = true,
  resetAfter = 1200,
  onHold,
  onTap,
  className = "",
} = {}) {
  const hintId = `hold-hint-${++uid}`;
  const button = h("button", `hold-button hold-button--${size}${className ? ` ${className}` : ""}`);
  button.type = "button";
  button.dataset.phase = "idle";
  button.dataset.direction = fillDirection === "up" ? "up" : "right";
  if (glow) button.dataset.glow = "true";
  button.setAttribute("aria-describedby", hintId);
  button.setAttribute("aria-live", "polite");
  Object.entries({
    "--hb-radius": `${radius}px`,
    "--hb-bg": backgroundColor,
    "--hb-fill": fillColor,
    "--hb-text": textColor,
    "--hb-fill-text": fillTextColor,
    "--hb-hold": `${holdTime}ms`,
    "--hb-cycles": holdTime / 1100,
    "--hb-release": `${releaseTime}ms`,
    "--hb-press": pressScale,
    "--hb-wave": `${wave ? waveAmplitude : 0}px`,
  }).forEach(([k, v]) => button.style.setProperty(k, v));
  const labels = () =>
    `<span class="hold-button__idle">${icon ? `<span class="hold-button__icon">${icon}</span>` : ""}${label}</span><span class="hold-button__done" aria-hidden="true">${doneIcon ? `<span class="hold-button__icon">${doneIcon}</span>` : ""}${doneLabel}</span>`;
  button.innerHTML = `<span class="hold-button__pulse" aria-hidden="true"></span><span class="hold-button__label">${labels()}</span><span class="hold-button__clip" aria-hidden="true"><span class="hold-button__fill"><span class="hold-button__label hold-button__label--fill">${labels()}</span></span><span class="hold-button__crest"><span class="hold-button__label hold-button__label--fill">${labels()}</span></span></span><span id="${hintId}" class="hold-button__sr">Press and hold for ${Math.round(holdTime / 100) / 10} seconds to confirm</span>`;

  let phase = "idle", input = null;
  const gesture = { pointerId: null, start: 0, rect: null };
  const timers = { complete: 0, reset: 0 };
  const m = { raf: 0, p: 0, from: 0, to: 0, start: 0 };
  const go = (next, kind = null) => {
    phase = next;
    input = kind;
    button.dataset.phase = next;
    if (kind) button.dataset.input = kind;
    else delete button.dataset.input;
    const done = next === "done";
    button.querySelector(":scope > .hold-button__label .hold-button__idle").setAttribute("aria-hidden", String(done));
    button.querySelector(":scope > .hold-button__label .hold-button__done").setAttribute("aria-hidden", String(!done));
  };
  const clearTimers = () => {
    clearTimeout(timers.complete);
    clearTimeout(timers.reset);
  };
  const drive = (to, duration, ease) => {
    cancelAnimationFrame(m.raf);
    m.from = m.p;
    m.to = to;
    m.start = performance.now();
    const step = (now) => {
      const t = duration > 0 ? Math.min(1, (now - m.start) / duration) : 1;
      m.p = m.from + (m.to - m.from) * ease(t);
      button.style.setProperty("--hb-p", m.p.toFixed(4));
      if (t < 1) {
        m.raf = requestAnimationFrame(step);
        return;
      }
      m.raf = 0;
      if (m.to === 1) complete();
    };
    m.raf = requestAnimationFrame(step);
  };
  const complete = () => {
    if (phase !== "holding") return;
    if (performance.now() - gesture.start < holdTime - 50) return;
    clearTimers();
    go("done", input);
    onHold?.();
    if (resetAfter > 0)
      timers.reset = setTimeout(() => {
        go("idle");
        drive(0, releaseTime, EASE_OUT);
      }, resetAfter);
  };
  const begin = (kind) => {
    if (button.disabled || phase !== "idle") return false;
    if (kind === "pointer") button.focus({ preventScroll: true });
    gesture.start = performance.now();
    gesture.rect = button.getBoundingClientRect();
    go("holding", kind);
    drive(1, holdTime, LINEAR);
    timers.complete = setTimeout(complete, holdTime + 100);
    return true;
  };
  const release = ({ drifted = false } = {}) => {
    if (phase !== "holding") return;
    clearTimers();
    gesture.pointerId = null;
    const held = performance.now() - gesture.start;
    go("idle");
    drive(0, releaseTime, EASE_OUT);
    if (!drifted && held < TAP_MS) onTap?.();
  };
  const endPointer = (ev, options) => {
    if (ev.pointerId !== gesture.pointerId) return;
    gesture.pointerId = null;
    try {
      if (button.hasPointerCapture(ev.pointerId)) button.releasePointerCapture(ev.pointerId);
    } catch {}
    release(options);
  };
  button.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || !ev.isPrimary || gesture.pointerId !== null) return;
    if (!begin("pointer")) return;
    gesture.pointerId = ev.pointerId;
    try {
      button.setPointerCapture(ev.pointerId);
    } catch {}
  });
  button.addEventListener("pointermove", (ev) => {
    if (ev.pointerId !== gesture.pointerId || !gesture.rect) return;
    const r = gesture.rect;
    if (ev.clientX < r.left - HIT_PAD || ev.clientX > r.right + HIT_PAD || ev.clientY < r.top - HIT_PAD || ev.clientY > r.bottom + HIT_PAD) endPointer(ev, { drifted: true });
  });
  button.addEventListener("pointerup", (ev) => endPointer(ev));
  button.addEventListener("pointercancel", (ev) => endPointer(ev, { drifted: true }));
  button.addEventListener("lostpointercapture", (ev) => endPointer(ev, { drifted: true }));
  button.addEventListener("pointerleave", (ev) => {
    if (ev.pointerType !== "touch") endPointer(ev, { drifted: true });
  });
  button.addEventListener("blur", () => release({ drifted: true }));
  button.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      release({ drifted: true });
      return;
    }
    if (ev.key === " " || ev.key === "Enter") {
      ev.preventDefault();
      if (!ev.repeat) begin("key");
    }
  });
  button.addEventListener("keyup", (ev) => {
    if (ev.key === " " || ev.key === "Enter") {
      ev.preventDefault();
      if (input === "key") release();
    }
  });
  button.addEventListener("contextmenu", (ev) => ev.preventDefault());
  const cancel = () => release({ drifted: true });
  window.addEventListener("blur", cancel);
  document.addEventListener("visibilitychange", () => document.hidden && cancel());
  new ResizeObserver(() => {
    button.style.setProperty("--hb-w", `${button.offsetWidth}px`);
    button.style.setProperty("--hb-h", `${button.offsetHeight}px`);
  }).observe(button);
  return button;
}

/* -------------------------------------------------------------- Status Mark */

const CHECK = "M7.5 12.25 10.5 15.25 16.75 8.75";
const CROSS = "M8.5 8.5 15.5 15.5M15.5 8.5 8.5 15.5";
const STATUS_TEXT = { pending: "Pending", running: "In progress", done: "Completed", failed: "Failed", cancelled: "Cancelled" };
const IDLE_DASH = 0.3;
// cubic-bezier(0.77, 0, 0.175, 1), the original MORPH curve
const morphEase = (() => {
  const x1 = 0.77, y1 = 0, x2 = 0.175, y2 = 1;
  const bez = (t, a, b) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x) => {
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (bez(mid, x1, x2) < x) lo = mid;
      else hi = mid;
    }
    return bez((lo + hi) / 2, y1, y2);
  };
})();
// critically damped spring with a 0.3 s settle, as `{ type: "spring", bounce: 0 }`
const springEase = (t) => 1 - (1 + 8 * t) * Math.exp(-8 * t);

/** Task status glyph: idle ring → progress arc → check / cross. Returns { el, set(status, progress) }. */
export function createStatusMark({
  status = "pending",
  progress,
  color = "currentColor",
  doneColor = "#22c55e",
  errorColor = "#ef4444",
  size = 20,
  strokeWidth = 2,
  dashes = 8,
  spinDuration = 1100,
  arcLength = 0.68,
  drawDuration = 240,
  fillOpacity = 0.06,
  label = "",
} = {}) {
  const r = 10 - strokeWidth / 2, C = 2 * Math.PI * r, P = C / Math.max(1, dashes);
  const root = h("span", "status-mark");
  root.setAttribute("role", "status");
  Object.entries({
    "--sm-size": `${size}px`,
    "--sm-stroke": strokeWidth,
    "--sm-color": color,
    "--sm-done": doneColor,
    "--sm-error": errorColor,
    "--sm-fill": fillOpacity,
    "--sm-draw": `${drawDuration}ms`,
  }).forEach(([k, v]) => root.style.setProperty(k, v));
  root.innerHTML = `<svg class="status-mark__glyph" viewBox="0 0 24 24" width="${size}" height="${size}" role="img"><circle class="status-mark__track" cx="12" cy="12" r="${r}" transform="rotate(-90 12 12)"></circle><circle class="status-mark__ring" cx="12" cy="12" r="${r}" transform="rotate(-90 12 12)"></circle><path class="status-mark__check" d="${CHECK}" pathLength="1"></path><path class="status-mark__cross" d="${CROSS}" pathLength="1"></path></svg>`;
  const svg = root.firstElementChild, ring = svg.querySelector(".status-mark__ring");
  const v = { mode: 0, arc: 1, travel: 0 };
  const anims = {};
  let gen = 0, current = null;

  const writeDash = () => {
    const dash = IDLE_DASH * P + (v.arc * C - IDLE_DASH * P) * v.mode;
    const gap = (1 - IDLE_DASH) * P + ((1 - v.arc) * C - (1 - IDLE_DASH) * P) * v.mode;
    ring.style.opacity = dash <= 0.01 ? "0" : "";
    ring.setAttribute("stroke-dasharray", `${Math.max(0, dash)} ${Math.max(0, gap)}`);
    ring.setAttribute("stroke-dashoffset", String(v.travel));
  };
  const animate = (key, to, duration, ease, { loopFrom, onDone } = {}) => {
    cancelAnimationFrame(anims[key] || 0);
    const from = loopFrom ?? v[key], start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      v[key] = from + (to - from) * ease(t);
      writeDash();
      if (t < 1) anims[key] = requestAnimationFrame(step);
      else if (loopFrom !== undefined) {
        // the dash pattern repeats every circumference, so restarting from `from` is seamless
        animate(key, to, duration, ease, { loopFrom: from });
      } else {
        anims[key] = 0;
        onDone?.();
      }
    };
    anims[key] = requestAnimationFrame(step);
  };

  const set = (next, nextProgress) => {
    const determinate = next === "running" && Number.isFinite(nextProgress);
    const sig = `${next}|${determinate ? nextProgress.toFixed(3) : ""}`;
    if (sig === current) return;
    const first = current === null;
    current = sig;
    const indeterminate = next === "running" && !determinate;
    const solid = next === "running" || next === "done" || next === "failed";
    const targetArc = indeterminate ? clamp01(arcLength) : determinate ? clamp01(nextProgress) : 1;
    root.dataset.status = next;
    if (indeterminate) root.dataset.indeterminate = "";
    else delete root.dataset.indeterminate;
    const spoken = STATUS_TEXT[next] + (determinate ? `, ${Math.round(clamp01(nextProgress) * 100)}%` : "");
    svg.setAttribute("aria-label", label ? `${label}: ${spoken}` : spoken);
    const g = ++gen;
    if (first || reducedMotion()) {
      Object.values(anims).forEach(cancelAnimationFrame);
      v.mode = solid ? 1 : 0;
      v.arc = targetArc;
      v.travel = 0;
      writeDash();
      if (indeterminate && !reducedMotion()) animate("travel", -C, spinDuration, LINEAR, { loopFrom: 0 });
      return;
    }
    if (v.mode === 0) v.arc = targetArc;
    animate("mode", solid ? 1 : 0, 300, morphEase);
    animate("arc", targetArc, 300, springEase);
    if (indeterminate) {
      animate("travel", v.travel - C, spinDuration, LINEAR, { loopFrom: v.travel });
      return;
    }
    const unit = determinate ? C : P;
    animate("travel", Math.floor(v.travel / unit) * unit, 300, springEase, {
      onDone: () => {
        if (gen === g) {
          v.travel = 0;
          writeDash();
        }
      },
    });
  };
  set(status, progress);
  return { el: root, set };
}
