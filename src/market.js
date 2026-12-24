// Live market. Follows the market register record only — contract-address state never gates it,
// it only decides whether row #1 is the live own token or the branded placeholder.
import { reduced } from "./fx.js";

const R = __REGISTER__;
const M = R.market;
const $ = (s, r = document) => r.querySelector(s);
const ownStated = R.ca.state === "stated" && !!R.ca.value;
const LOGO = "brand/xavvi-logo-96.png";
const BOARD_ROWS = 9; // row #1 is the own token (or placeholder); trending fills #2-#10

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (v) => { const n = typeof v === "string" ? parseFloat(v) : v; return Number.isFinite(n) ? n : null; };
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 2 });
const fmt = {
  price(v) {
    if (v >= 1000) return "$" + v.toLocaleString("en", { maximumFractionDigits: 2 });
    if (v >= 1) return "$" + v.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
    if (v === 0) return "$0";
    return "$" + v.toFixed(Math.min(12, Math.max(4, 3 - Math.floor(Math.log10(v))))).replace(/0+$/, "");
  },
  chg: (v) => (v > 0 ? "+" : "") + v.toFixed(2) + "%",
  usd: (v) => "$" + compact.format(v),
};
const DASH = "—";

async function fj(url, ms = 10000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { signal: ac.signal, headers: { accept: "application/json" } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
async function retry(fn, tries = 3, base = 1200) {
  let err;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) { err = e; if (i < tries - 1) await new Promise((r) => setTimeout(r, base * 2 ** i)); }
  }
  throw err;
}
const bestPair = (pairs) => (Array.isArray(pairs) ? pairs : pairs?.pairs || []).filter(Boolean).sort((a, b) => (num(b?.volume?.h24) || 0) - (num(a?.volume?.h24) || 0))[0] || null;

/* ---------- logos ---------- */
function setLogo(box, urls, letter, brand) {
  const list = urls.filter(Boolean);
  const tile = () => { box.classList.remove("brandlogo"); box.textContent = (letter || "?").slice(0, 1).toUpperCase(); };
  const tryNext = (i) => {
    if (i >= list.length) return tile();
    const img = new Image();
    img.alt = ""; img.decoding = "async"; img.referrerPolicy = "no-referrer";
    img.onload = () => { box.textContent = ""; box.appendChild(img); };
    img.onerror = () => tryNext(i + 1);
    img.src = list[i];
  };
  if (brand) box.classList.add("brandlogo"); else box.classList.remove("brandlogo");
  if (!list.length) return tile();
  tryNext(0);
}

/* ---------- number cells: count-up + flash ---------- */
function setNum(el, value, f, withClass) {
  if (value == null) { el.textContent = DASH; el._v = undefined; return; }
  const old = el._v;
  el._v = value;
  if (withClass) { el.classList.toggle("up", value > 0); el.classList.toggle("down", value < 0); }
  if (reduced()) { el.textContent = f(value); return; }
  if (old === value) { el.textContent = f(value); return; }
  const from = old == null ? 0 : old;
  if (old != null) {
    const cls = value > old ? "flash-up" : "flash-down";
    el.classList.remove("flash-up", "flash-down"); void el.offsetWidth; el.classList.add(cls);
    el.addEventListener("animationend", () => el.classList.remove("flash-up", "flash-down"), { once: true });
  }
  cancelAnimationFrame(el._raf);
  const t0 = performance.now(), dur = 800;
  const step = (t) => {
    const p = Math.min(1, (t - t0) / dur), e = p === 1 ? 1 : 1 - 2 ** (-10 * p);
    el.textContent = f(from + (value - from) * e);
    if (p < 1) el._raf = requestAnimationFrame(step); else el.textContent = f(value);
  };
  el._raf = requestAnimationFrame(step);
}

/* ---------- rows ---------- */
const rowsBox = $("#rows");
const ticker = $("#ticker");
const errBox = $("#board-err");

function rowHTML(i, k) {
  return `<a class="row spot fade-in" role="row" data-k="${esc(k)}" style="--i:${i}">
    <span class="rk" role="cell">${i + 2}</span>
    <span class="tk" role="cell"><span class="lg"></span><span class="nm"><b></b><i></i></span></span>
    <span class="c price" role="cell"></span><span class="c chg" role="cell"></span>
    <span class="c vol hide-m" role="cell"></span><span class="c liq hide-m" role="cell"></span></a>`;
}
function fillRow(el, it) {
  el.querySelector(".nm b").textContent = it.symbol || DASH;
  el.querySelector(".nm i").textContent = it.name || "";
  if (!el._logo || el._logo !== it.img) { el._logo = it.img; setLogo(el.querySelector(".lg"), [it.img], it.symbol); }
  setNum(el.querySelector(".price"), it.price, fmt.price);
  setNum(el.querySelector(".chg"), it.chg, fmt.chg, true);
  setNum(el.querySelector(".vol"), it.vol, fmt.usd);
  setNum(el.querySelector(".liq"), it.liq, fmt.usd);
  if (it.url) el.setAttribute("href", it.url), el.setAttribute("target", "_blank"), el.setAttribute("rel", "noopener noreferrer");
}

let shown = []; // keys currently rendered in #rows
function renderBoard(items) {
  const keys = items.map((i) => i.addr);
  if (keys.join() !== shown.join()) {
    rowsBox.innerHTML = items.map((it, i) => rowHTML(i, it.addr)).join("");
    shown = keys;
  }
  items.forEach((it, i) => fillRow(rowsBox.children[i], it));
}
function renderTicker(items) {
  const keys = items.map((i) => i.addr).join();
  if (ticker._keys !== keys) {
    const one = items.map((it) => `<span class="tk-item" data-k="${esc(it.addr)}"><span class="lg"></span><span>${esc(it.symbol || DASH)}</span><span class="px"></span><span class="c chg"></span></span>`).join("");
    ticker.innerHTML = one + one;
    ticker._keys = keys;
  }
  ticker.querySelectorAll(".tk-item").forEach((el, n) => {
    const it = items[n % items.length];
    if (el._logo !== it.img) { el._logo = it.img; setLogo(el.querySelector(".lg"), [it.img], it.symbol); }
    el.querySelector(".px").textContent = it.price == null ? DASH : fmt.price(it.price);
    const c = el.querySelector(".chg"); const v = it.chg;
    c.textContent = v == null ? DASH : fmt.chg(v);
    c.classList.toggle("up", v > 0); c.classList.toggle("down", v < 0);
  });
}
function dashRows() {
  const items = Array.from({ length: BOARD_ROWS }, (_, i) => ({ addr: "dash" + i, symbol: DASH, name: "No data" }));
  renderBoard(items);
  ticker.innerHTML = `<span class="tk-item"><span class="px">${DASH}</span></span>`; ticker._keys = "";
}

/* ---------- status ---------- */
const pill = $("#status-pill"), pillText = $("#status-text");
function setPill(state) {
  pill.dataset.state = state;
  pillText.textContent = { live: "Market feed live", retry: "Reconnecting to market feed", down: "Market feed unreachable", loading: "Syncing market feed" }[state];
}
function setErr(msg) { errBox.hidden = !msg; errBox.textContent = msg || ""; }

/* ---------- trending ---------- */
let last = []; // last good trending items
async function loadTrending() {
  const boosts = await retry(() => fj(M.boosts));
  const seen = new Set();
  const top = (Array.isArray(boosts) ? boosts : [])
    .filter((b) => b && b.chainId === "solana" && b.tokenAddress && !seen.has(b.tokenAddress) && seen.add(b.tokenAddress))
    .sort((a, b) => (num(b.totalAmount) || 0) - (num(a.totalAmount) || 0))
    .slice(0, M.limit);
  if (!top.length) throw new Error("empty");
  const res = await Promise.allSettled(top.map((b) => retry(() => fj(M.tokens + b.tokenAddress), 2, 800)));
  const items = top.map((b, i) => {
    const p = res[i].status === "fulfilled" ? bestPair(res[i].value) : null;
    const prev = last.find((x) => x.addr === b.tokenAddress);
    if (!p) return prev || { addr: b.tokenAddress, symbol: DASH, name: "Unavailable", img: b.icon, url: b.url, price: null, chg: null, vol: null, liq: null };
    return {
      addr: b.tokenAddress,
      symbol: p.baseToken?.symbol, name: p.baseToken?.name,
      img: p.info?.imageUrl || b.icon, url: p.url || b.url,
      price: num(p.priceUsd), chg: num(p.priceChange?.h24), vol: num(p.volume?.h24), liq: num(p.liquidity?.usd),
    };
  });
  last = items;
  render();
}
function render() {
  // Dedup: own token never appears again among rows 2-10.
  const list = ownStated ? last.filter((i) => i.addr !== R.ca.value) : last;
  renderBoard(list.slice(0, BOARD_ROWS));
  renderTicker(list);
  renderStats(list);
}

/* ---------- live stat strip: only figures summed from the data above ---------- */
function renderStats(list) {
  const ok = list.filter((i) => i.price != null);
  const sum = (k) => ok.reduce((a, i) => a + (i[k] || 0), 0);
  const set = (id, v, f) => { const el = $(id); if (el) setNum(el, v, f); };
  set("#st-pairs", ok.length, (v) => String(Math.round(v)));
  set("#st-vol", sum("vol"), fmt.usd);
  set("#st-liq", sum("liq"), fmt.usd);
  const best = ok.filter((i) => i.chg != null).sort((a, b) => b.chg - a.chg)[0];
  if (best) { set("#st-move", best.chg, fmt.chg); const s = $("#st-sym"); if (s) s.textContent = best.symbol || ""; }
}

/* ---------- own token (DexScreener + pump.fun, fully parallel) ---------- */
const own = { dex: null, pump: null };
const ownEl = $("#own-row");
function renderOwn() {
  if (!ownStated || !ownEl) return;
  const p = own.dex, pf = own.pump;
  const sym = p?.baseToken?.symbol || pf?.symbol, name = p?.baseToken?.name || pf?.name;
  ownEl.querySelector(".nm b").textContent = sym || DASH;
  ownEl.querySelector(".nm i").textContent = name || "";
  const key = [pf?.image_uri, p?.info?.imageUrl].join("|");
  if (ownEl._logo !== key) { ownEl._logo = key; setLogo(ownEl.querySelector(".lg"), [pf?.image_uri, p?.info?.imageUrl, LOGO], sym); }
  if (p) {
    setNum(ownEl.querySelector(".price"), num(p.priceUsd), fmt.price);
    setNum(ownEl.querySelector(".chg"), num(p.priceChange?.h24), fmt.chg, true);
    setNum(ownEl.querySelector(".vol"), num(p.volume?.h24), fmt.usd);
    setNum(ownEl.querySelector(".liq"), num(p.liquidity?.usd), fmt.usd);
    if (p.url) {
      ownEl.setAttribute("href", p.url); ownEl.setAttribute("target", "_blank"); ownEl.setAttribute("rel", "noopener noreferrer");
      const tb = $("#trade");
      if (tb && tb.tagName === "BUTTON") {
        const a = document.createElement("a");
        a.id = "trade"; a.className = tb.className; a.href = p.url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.innerHTML = "Open pair";
        tb.replaceWith(a);
      }
    }
  }
}
function loadOwn() {
  const ca = R.ca.value;
  const a = fj(M.dex + ca).then((j) => { own.dex = bestPair(j); renderOwn(); }).catch(() => { renderOwn(); });
  const b = fj(M.pump + ca).then((j) => { own.pump = j; renderOwn(); }).catch(() => { renderOwn(); });
  return Promise.allSettled([a, b]); // neither blocks the other
}

/* ---------- poll loop ---------- */
let timer = 0, fails = 0, inflight = false;
function schedule() {
  clearTimeout(timer);
  if (document.hidden) return;
  const d = fails ? Math.min(M.pollMs, 4000 * 2 ** (fails - 1)) : M.pollMs;
  timer = setTimeout(cycle, d);
}
async function cycle() {
  if (inflight) return;
  inflight = true;
  if (ownStated) loadOwn();
  try {
    await loadTrending();
    fails = 0; setPill("live"); setErr("");
  } catch {
    fails++;
    if (last.length) { setPill("retry"); setErr("Refresh failed. Showing the last good data while retrying."); }
    else { setPill("down"); setErr("Market source unreachable. Retrying automatically."); dashRows(); }
  } finally { inflight = false; schedule(); }
}
document.addEventListener("visibilitychange", () => { if (document.hidden) clearTimeout(timer); else cycle(); });

export function startMarket() {
  if (ownStated && ownEl) ownEl.querySelectorAll(".c").forEach((c) => (c.textContent = "·"));
  setPill("loading");
  cycle();
}
