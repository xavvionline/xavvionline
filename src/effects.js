// Depth + motion layer. Rules: transform/opacity first, one shared loop (motion.js), nothing runs off-screen,
// pointer-only effects need a fine pointer, and every effect has a zero-motion fallback via reduced().
import { reduced, rgbOf } from "./fx.js";
import { MOTION, sched, finePointer, clamp } from "./motion.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------- word splitting (headline intro + scroll-revealed section titles) ---------- */
export function splitWords(el, start = 0) {
  let i = start;
  const walk = (node) => {
    for (const n of [...node.childNodes]) {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.append(document.createTextNode(" ")); return; }
          const w = document.createElement("span"), wi = document.createElement("span");
          w.className = "w"; wi.className = "wi"; wi.style.setProperty("--i", String(i++)); wi.textContent = part;
          w.append(wi); frag.append(w);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && !n.classList.contains("sol")) walk(n);
    }
  };
  walk(el);
  el.classList.add("split");
  return i;
}

export function initSplit() {
  const els = $$("[data-split]");
  if (reduced() || !("IntersectionObserver" in window)) return; // plain, fully visible text
  els.forEach((e) => splitWords(e));
  const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("split-in"); io.unobserve(e.target); } }), { threshold: 0.35 });
  els.forEach((e) => io.observe(e));
}

/* ---------- intro sequence: <= MOTION.dur.intro, skippable, never blocks content ---------- */
export function initIntro() {
  const root = document.documentElement;
  if (reduced() || !root.classList.contains("intro-run")) return; // head script only sets it when motion is allowed
  const h1 = $("#hero-title");
  if (h1) splitWords(h1);
  let done = false;
  const end = () => { if (done) return; done = true; root.classList.remove("intro-run", "intro-go", "intro-skip"); };
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add("intro-go")));
  const skip = () => { root.classList.add("intro-skip"); setTimeout(end, 50); };
  ["pointerdown", "keydown", "wheel", "touchstart"].forEach((t) => addEventListener(t, skip, { once: true, passive: true }));
  setTimeout(end, MOTION.dur.intro);
}

/* ---------- hero constellation field: palette colours, pointer attraction, capped by width ---------- */
export function initField() {
  const cv = $("#field"), hero = $("#hero");
  if (!cv || !hero) return;
  const ctx = cv.getContext("2d");
  if (!ctx) return;
  const F = MOTION.field, c1 = rgbOf("--lime"), c2 = rgbOf("--leaf");
  let w = 0, h = 0, dpr = 1, pts = [], on = false, last = 0;
  const ptr = { x: 0, y: 0, on: false };
  const rand = (a, b) => a + Math.random() * (b - a);
  const make = () => {
    const n = clamp(Math.floor(w / F.per), F.min, F.max);
    pts = Array.from({ length: n }, () => ({ x: rand(0, w), y: rand(0, h), vx: rand(-0.18, 0.18), vy: rand(-0.18, 0.18), r: rand(0.7, 1.9) }));
  };
  const size = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = cv.clientWidth; h = cv.clientHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    make();
  };
  const render = () => {
    ctx.clearRect(0, 0, w, h);
    const L = F.link, L2 = L * L, B = 4; // links batched into B alpha buckets: B strokes per frame instead of one per pair
    const paths = Array.from({ length: B }, () => new Path2D());
    ctx.lineWidth = 1;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      for (let j = i + 1; j < pts.length; j++) {
        const b = pts[j], dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
        if (d2 < L2) { const k = Math.min(B - 1, Math.floor((1 - Math.sqrt(d2) / L) * B)); paths[k].moveTo(a.x, a.y); paths[k].lineTo(b.x, b.y); }
      }
    }
    for (let k = 0; k < B; k++) { ctx.strokeStyle = `rgba(${c2[0]},${c2[1]},${c2[2]},${((k + 1) / B) * 0.36})`; ctx.stroke(paths[k]); }
    for (const p of pts) { ctx.fillStyle = `rgba(${c1[0]},${c1[1]},${c1[2]},0.82)`; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill(); }
  };
  const step = (dt) => {
    for (const p of pts) {
      if (ptr.on) {
        const dx = ptr.x - p.x, dy = ptr.y - p.y, d = Math.hypot(dx, dy);
        if (d < F.attract && d > 1) { const f = (1 - d / F.attract) * 0.05 * dt; p.vx += (dx / d) * f; p.vy += (dy / d) * f; }
      }
      p.vx *= 0.992; p.vy *= 0.992;
      const sp = Math.hypot(p.vx, p.vy); if (sp > 1.1) { p.vx = (p.vx / sp) * 1.1; p.vy = (p.vy / sp) * 1.1; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.x < -10) p.x = w + 10; else if (p.x > w + 10) p.x = -10;
      if (p.y < -10) p.y = h + 10; else if (p.y > h + 10) p.y = -10;
    }
  };
  const task = (ts) => {
    if (!on || document.hidden) return false;
    if (ts - last < 30) return true; // ~30fps cap: plenty for slow drift, half the raster cost
    const dt = Math.min(2.5, (ts - last) / 16.67 || 1); last = ts;
    step(dt); render();
    return true;
  };
  size(); render();
  if (reduced()) { new ResizeObserver(() => { size(); render(); }).observe(cv); return; } // static constellation, zero motion
  new ResizeObserver(() => { size(); if (!on) render(); }).observe(cv);
  new IntersectionObserver(([e]) => { on = e.isIntersecting; if (on) { last = performance.now(); sched.add(task); } else sched.del(task); }).observe(hero);
  hero.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const r = cv.getBoundingClientRect(); ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top; ptr.on = true;
  }, { passive: true });
  hero.addEventListener("pointerleave", () => { ptr.on = false; });
}

/* ---------- pointer effects (fine pointer only): cursor glow, magnetic buttons, damped 3D tilt ---------- */
export function initPointerFx() {
  if (reduced() || !finePointer()) return;
  document.documentElement.classList.add("fx-pointer");
  const glow = $(".glow");
  const T = MOTION.tilt, M = MOTION.magnet;
  const g = { x: 0, y: 0, tx: 0, ty: 0, on: false };
  const items = new Set();
  const mk = (el, kind) => ({ el, kind, x: 0, y: 0, tx: 0, ty: 0, live: false });

  const tick = () => {
    let busy = false;
    if (glow && g.on) {
      g.x += (g.tx - g.x) * 0.16; g.y += (g.ty - g.y) * 0.16;
      glow.style.transform = `translate3d(${g.x - 210}px,${g.y - 210}px,0)`;
      if (Math.abs(g.tx - g.x) + Math.abs(g.ty - g.y) > 0.3) busy = true;
    }
    for (const it of items) {
      const k = it.kind === "tilt" ? T.damp : M.damp;
      it.x += (it.tx - it.x) * k; it.y += (it.ty - it.y) * k;
      const moving = Math.abs(it.tx - it.x) + Math.abs(it.ty - it.y) > 0.02;
      if (it.kind === "tilt") it.el.style.transform = `perspective(${T.perspective}px) rotateX(${it.y.toFixed(2)}deg) rotateY(${it.x.toFixed(2)}deg)`;
      else it.el.style.translate = `${it.x.toFixed(2)}px ${it.y.toFixed(2)}px`;
      if (moving || it.live) busy = true;
      else { it.el.style.transform = ""; it.el.style.translate = ""; items.delete(it); }
    }
    return busy;
  };
  const wake = () => sched.add(tick);

  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    g.tx = e.clientX; g.ty = e.clientY;
    if (!g.on) { g.on = true; g.x = g.tx; g.y = g.ty; glow && glow.classList.add("on"); }
    wake();
  }, { passive: true });
  document.addEventListener("pointerleave", () => { g.on = false; glow && glow.classList.remove("on"); });

  $$(".tilt").forEach((el) => {
    const it = mk(el, "tilt");
    el.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      const r = el.getBoundingClientRect(), px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
      it.tx = px * T.max * 2; it.ty = -py * T.max * 2; it.live = true; items.add(it); wake();
    }, { passive: true });
    el.addEventListener("pointerleave", () => { it.tx = 0; it.ty = 0; it.live = false; items.add(it); wake(); });
  });
  $$(".mag").forEach((el) => {
    const it = mk(el, "mag");
    el.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse" || el.disabled || el.getAttribute("aria-disabled") === "true") return;
      const r = el.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      it.tx = clamp(dx * M.pull, -M.max, M.max); it.ty = clamp(dy * M.pull, -M.max, M.max); it.live = true; items.add(it); wake();
    }, { passive: true });
    el.addEventListener("pointerleave", () => { it.tx = 0; it.ty = 0; it.live = false; items.add(it); wake(); });
  });
}

/* ---------- scroll-linked: parallax layers + the path that draws as you scroll ---------- */
export function initScrollFx() {
  const par = $$("[data-parallax]");
  const flow = $("#flow"), path = $(".flow-path .draw"), steps = $$("#flow .step");
  const vis = new Set();
  const flowDone = () => { if (path) path.style.strokeDashoffset = "0"; steps.forEach((s) => s.classList.add("on")); };
  if (reduced()) { flowDone(); return; }
  if (path) path.style.strokeDashoffset = "1";
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) vis.add(e.target); else vis.delete(e.target); wake(); }), { rootMargin: "20% 0px" });
  par.forEach((p) => io.observe(p));
  if (flow) io.observe(flow);
  const task = () => {
    const vh = innerHeight;
    for (const el of vis) {
      if (el === flow) {
        const r = flow.getBoundingClientRect();
        const p = clamp((vh * 0.7 - r.top) / (r.height * 0.82), 0, 1);
        if (path) path.style.strokeDashoffset = String(1 - p);
        steps.forEach((s) => { const sr = s.getBoundingClientRect(); s.classList.toggle("on", sr.top + 40 < vh * 0.72); });
      } else {
        const r = el.getBoundingClientRect(), f = parseFloat(el.dataset.parallax || "0.1");
        el.style.transform = `translate3d(0,${((r.top + r.height / 2 - vh / 2) * f).toFixed(1)}px,0)`;
      }
    }
    return false; // settled: re-armed by the next scroll event
  };
  const wake = () => sched.add(task);
  addEventListener("scroll", wake, { passive: true });
  addEventListener("resize", wake);
  wake();
}

/* ---------- pause every CSS animation inside sections that are off-screen ---------- */
export function initPause() {
  if (!("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("paused", !e.isIntersecting)), { rootMargin: "80px 0px" });
  $$("main > section, .foot").forEach((s) => io.observe(s));
}

/* ---------- FAQ accordion (height animates through grid-template-rows) ---------- */
export function initFaq() {
  $$(".faq-q").forEach((b) => b.addEventListener("click", () => {
    const open = b.getAttribute("aria-expanded") === "true";
    b.setAttribute("aria-expanded", String(!open));
    b.closest(".faq-item").classList.toggle("open", !open);
  }));
}
