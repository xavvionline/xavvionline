// Motion layer: spring reveals, parallax, spotlight, progress. Everything is a no-op under reduced motion.
import { MOTION, sched, clamp } from "./motion.js";
const rmq = matchMedia("(prefers-reduced-motion: reduce)");
export const reduced = () => rmq.matches;

// Damped harmonic oscillator, fixed-step integrated (semi-implicit Euler, 1/240 s).
function spring(el, delay) {
  const { k, c, m } = MOTION.spring; // stiffness, damping, mass
  let x = 0, v = 0, last = null;
  const apply = (p) => {
    el.style.opacity = String(clamp(p, 0, 1));
    el.style.transform = `translate3d(0,${((1 - p) * 42).toFixed(2)}px,0) scale(${(0.97 + 0.03 * p).toFixed(4)})`;
  };
  const frame = (t) => {
    if (last == null) last = t;
    const dt = Math.min(0.034, (t - last) / 1000);
    last = t;
    const n = Math.max(1, Math.ceil(dt * 240));
    const h = dt / n;
    for (let i = 0; i < n; i++) { v += ((-k * (x - 1) - c * v) / m) * h; x += v * h; }
    if (Math.abs(x - 1) < 0.0015 && Math.abs(v) < 0.002) { el.style.opacity = "1"; el.style.transform = ""; el.classList.add("in"); return false; }
    apply(x);
    return true;
  };
  apply(0);
  setTimeout(() => sched.add(frame), delay);
}

export function initReveal() {
  const els = [...document.querySelectorAll("[data-reveal]")];
  if (reduced() || !("IntersectionObserver" in window)) { els.forEach((e) => (e.style.opacity = "1")); return; }
  document.documentElement.classList.add("rv");
  let batch = 0, timer = 0;
  const io = new IntersectionObserver((entries) => {
    entries.filter((e) => e.isIntersecting).forEach((e) => {
      const el = e.target;
      io.unobserve(el);
      const sib = el.parentElement && el.parentElement.hasAttribute("data-stagger");
      const delay = sib ? [...el.parentElement.children].indexOf(el) * MOTION.stagger.card + 30 : batch * 75;
      batch++;
      spring(el, delay);
    });
    clearTimeout(timer);
    timer = setTimeout(() => (batch = 0), 200);
  }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
  els.forEach((e) => io.observe(e));
}

export function initProgress() {
  const bar = document.querySelector("#progress i");
  if (!bar) return;
  const upd = () => {
    const h = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${h > 0 ? clamp(scrollY / h, 0, 1) : 0})`;
  };
  addEventListener("scroll", upd, { passive: true });
  addEventListener("resize", upd);
  upd();
}

export function initSpotlight() {
  document.addEventListener("pointermove", (e) => {
    const s = e.target.closest && e.target.closest(".spot");
    if (!s) return;
    const r = s.getBoundingClientRect();
    s.style.setProperty("--mx", e.clientX - r.left + "px");
    s.style.setProperty("--my", e.clientY - r.top + "px");
  }, { passive: true });
}

export function initParallax() {
  const hero = document.getElementById("hero");
  const layers = [...document.querySelectorAll(".layer")];
  if (!hero || reduced() || !layers.length) return;
  let tx = 0, ty = 0, cx = 0, cy = 0, sy = 0, csy = 0;
  const loop = () => {
    cx += (tx - cx) * 0.08; cy += (ty - cy) * 0.08; csy += (sy - csy) * 0.1;
    for (const l of layers) {
      const d = parseFloat(l.dataset.depth || "1");
      l.style.transform = `translate3d(${(cx * d * 22).toFixed(2)}px,${(cy * d * 18 - csy * d * 60).toFixed(2)}px,0)`;
    }
    return Math.abs(tx - cx) + Math.abs(ty - cy) + Math.abs(sy - csy) > 0.002;
  };
  const kick = () => sched.add(loop);
  hero.addEventListener("pointermove", (e) => {
    const r = hero.getBoundingClientRect();
    tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
    ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
    kick();
  }, { passive: true });
  hero.addEventListener("pointerleave", () => { tx = 0; ty = 0; kick(); });
  addEventListener("scroll", () => { sy = clamp(scrollY / hero.offsetHeight, 0, 1.2); kick(); }, { passive: true });
}

/* ---------- dither warp canvas (studied shader: warp / 8x8 / speed .23 / size 1.3 / scale .46) ---------- */
const BAYER = (() => {
  let m = [[0]];
  for (let n = 1; n < 8; n *= 2) {
    const s = m.length, o = Array.from({ length: s * 2 }, () => Array(s * 2).fill(0));
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const v = m[y][x] * 4;
      o[y][x] = v; o[y][x + s] = v + 2; o[y + s][x] = v + 3; o[y + s][x + s] = v + 1;
    }
    m = o;
  }
  return m.map((r) => r.map((v) => (v + 0.5) / 64));
})();
export function rgbOf(cssVar) {
  const p = document.createElement("i");
  p.style.color = `var(${cssVar})`;
  document.body.appendChild(p);
  const m = getComputedStyle(p).color.match(/[\d.]+/g) || [0, 0, 0];
  p.remove();
  return m.slice(0, 3).map(Number);
}
export function initDither() {
  const SPEED = 0.23, SIZE = 1.3, SCALE = 0.46;
  const cell = Math.max(2, Math.round(SIZE * 2.4));
  document.querySelectorAll("canvas.dither").forEach((cv) => {
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const [r, g, b] = rgbOf(cv.dataset.color || "--lime");
    const alpha = Math.round(255 * parseFloat(cv.dataset.alpha || "0.5"));
    let w = 0, h = 0, img = null, t = Math.random() * 10, last = 0, on = true;
    const size = () => {
      w = Math.max(8, Math.ceil(cv.clientWidth / cell)); h = Math.max(8, Math.ceil(cv.clientHeight / cell));
      cv.width = w; cv.height = h; img = ctx.createImageData(w, h);
    };
    const draw = () => {
      const d = img.data, k = SCALE * 7;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const nx = x / w, ny = y / h;
        // warp field: nested sines displace each other, then 8x8 ordered threshold
        const v = 0.5 + 0.25 * Math.sin(nx * k * 2.2 + t + Math.sin(ny * k * 1.7 - t * 0.7) * 1.6) + 0.25 * Math.sin((nx + ny) * k * 1.3 - t * 0.9);
        const i = (y * w + x) * 4, on = v * (0.35 + 0.65 * (1 - ny * 0.55)) > BAYER[y & 7][x & 7] + 0.25;
        d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = on ? alpha : 0;
      }
      ctx.putImageData(img, 0, 0);
    };
    const loop = (ts) => {
      if (!on || document.hidden) return false;
      const dt = Math.min(0.1, (ts - last) / 1000 || 0);
      if (ts - last > 55) { last = ts; t += dt * SPEED * 6; draw(); } // ~18 fps, pixel art needs no more
      return true;
    };
    size(); draw();
    if (reduced()) return; // one static frame, zero motion
    new ResizeObserver(() => { size(); draw(); }).observe(cv);
    new IntersectionObserver(([e]) => { on = e.isIntersecting; if (on) sched.add(loop); else sched.del(loop); }).observe(cv);
  });
}

/* ---------- terminal typing: 34 ms per character, 1800 ms idle, loops ---------- */
export function initTerminal() {
  const lines = [...document.querySelectorAll("#terminal code[data-t]")];
  if (!lines.length) return;
  const texts = lines.map((l) => l.dataset.t);
  const show = (n) => { // n = characters typed in total; caret sits on exactly one line
    let left = n, active = lines.length - 1;
    for (let i = 0, rest = n; i < lines.length; i++) { if (rest < texts[i].length) { active = i; break; } rest -= texts[i].length; }
    lines.forEach((el, i) => {
      const t = texts[i], k = Math.max(0, Math.min(t.length, left)); left -= t.length;
      el.innerHTML = "";
      const a = document.createElement("span"); a.textContent = t.slice(0, k);
      const caret = document.createElement("i"); caret.className = "caret"; caret.hidden = i !== active;
      const u = document.createElement("span"); u.className = "untyped"; u.textContent = t.slice(k);
      el.append(a, caret, u);
    });
  };
  const total = texts.join("").length;
  if (reduced()) { show(total); return; }
  let n = 0, timer = 0;
  const tick = () => {
    n++; show(n);
    if (n >= total) { timer = setTimeout(() => { n = 0; show(0); timer = setTimeout(tick, 34); }, 1800 + 1800); return; }
    timer = setTimeout(tick, 34);
  };
  show(0); tick();
  document.addEventListener("visibilitychange", () => { if (document.hidden) clearTimeout(timer); else tick(); });
}
