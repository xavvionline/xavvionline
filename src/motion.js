// Motion tokens + the one shared frame loop. Every timing the JS and the stylesheet use comes from here;
// applyTokens() publishes them as CSS custom properties so the two never drift apart.
export const MOTION = {
  spring: { k: 170, c: 18, m: 1 },                     // stiffness, damping, mass (reveal solver)
  dur: { xs: 160, s: 250, m: 450, l: 700, intro: 1600 },  // ms
  ease: { out: "cubic-bezier(0.22, 1, 0.36, 1)", inOut: "cubic-bezier(0.65, 0, 0.35, 1)" },
  stagger: { word: 70, card: 90, row: 55 },            // ms
  tilt: { max: 7, damp: 0.12, perspective: 900 },      // deg, lerp factor, px
  magnet: { radius: 90, pull: 0.28, max: 9, damp: 0.18 },
  field: { min: 28, max: 90, per: 18, link: 120, attract: 170 },
};

export function applyTokens() {
  const s = document.documentElement.style, d = MOTION.dur;
  for (const k of Object.keys(d)) s.setProperty(`--m-${k}`, d[k] + "ms");
  s.setProperty("--ease-out", MOTION.ease.out);
  s.setProperty("--ease-in-out", MOTION.ease.inOut);
  s.setProperty("--st-word", MOTION.stagger.word + "ms");
  s.setProperty("--st-card", MOTION.stagger.card + "ms");
  s.setProperty("--persp", MOTION.tilt.perspective + "px");
}

// One requestAnimationFrame loop for every continuous effect. A task returns false when it has settled
// (it is dropped and re-added by whatever event wakes it), so nothing spins while idle or off-screen.
const tasks = new Set();
let raf = 0;
function frame(t) {
  raf = 0;
  if (document.hidden) return;
  for (const f of [...tasks]) if (f(t) === false) tasks.delete(f);
  if (tasks.size) raf = requestAnimationFrame(frame);
}
export const sched = {
  add(f) { tasks.add(f); if (!raf && !document.hidden) raf = requestAnimationFrame(frame); },
  del(f) { tasks.delete(f); },
  size: () => tasks.size,
};
document.addEventListener("visibilitychange", () => { if (!document.hidden && tasks.size && !raf) raf = requestAnimationFrame(frame); });

export const finePointer = () => matchMedia("(hover: hover) and (pointer: fine)").matches;
export const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
