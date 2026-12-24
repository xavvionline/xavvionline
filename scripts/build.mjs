import { build as esbuild, transform } from "esbuild";
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withOverride, isStated, validCa, handleOf } from "../src/register.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.resolve(root, process.env.XAVVI_OUT || "dist");
const register = withOverride(process.env.XAVVI_REGISTER);
const rd = (p) => fs.readFileSync(path.join(root, p), "utf8");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---- palette is read from tokens.css, never retyped ----
const tokens = rd("src/tokens.css");
const tok = (n) => (tokens.match(new RegExp(`--${n}:\\s*(#[0-9a-fA-F]{6})`)) || [])[1];
const LIME = tok("lime"), INK = tok("ink"), DEEP = tok("deep");
if (!LIME || !INK || !DEEP) throw new Error("tokens.css is missing --lime/--ink/--deep");

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, "assets"), { recursive: true });
fs.mkdirSync(path.join(out, "brand"), { recursive: true });

// ---- logo assets (explicitly copied into dist/brand) ----
const OPAQUE = path.join(root, "brand/LOGO XAVVI PNG.png");      // colortype 2, lime field
const ALPHA = path.join(root, "brand/LOGO XAVVI PNG...png");      // colortype 6, 89.5% alpha-0 with black RGB
const BBOX = { left: 580, top: 593, width: 845, height: 815 };    // measured glyph bounds (alpha/lum scan)
const cx = 580 + 845 / 2, cy = 593 + 815 / 2;
const SQ = 1000;
const sqRegion = { left: Math.round(cx - SQ / 2), top: Math.round(cy - SQ / 2), width: SQ, height: SQ };

// opaque tile for brand-logo uses (header, footer, own-row placeholder)
await sharp(OPAQUE).extract(sqRegion).resize(192, 192, { kernel: "lanczos3" }).png({ compressionLevel: 9 }).toFile(path.join(out, "brand/xavvi-logo-96.png"));
await sharp(OPAQUE).extract(sqRegion).resize(512, 512, { kernel: "lanczos3" }).png({ compressionLevel: 9 }).toFile(path.join(out, "brand/xavvi-logo-512.png"));

// transparent glyph (CSS mask source). Source has pure-black RGB under alpha 0, so resize premultiplied.
{
  const { data, info } = await sharp(ALPHA).ensureAlpha().extract(sqRegion).raw().toBuffer({ resolveWithObject: true });
  const pm = Buffer.from(data);
  for (let i = 0; i < pm.length; i += 4) { const a = pm[i + 3] / 255; pm[i] = Math.round(pm[i] * a); pm[i + 1] = Math.round(pm[i + 1] * a); pm[i + 2] = Math.round(pm[i + 2] * a); }
  const small = await sharp(pm, { raw: { width: info.width, height: info.height, channels: 4 } }).resize(512, 512, { kernel: "lanczos3" }).raw().toBuffer();
  for (let i = 0; i < small.length; i += 4) { const a = small[i + 3] / 255; if (a > 0) { small[i] = Math.min(255, Math.round(small[i] / a)); small[i + 1] = Math.min(255, Math.round(small[i + 1] / a)); small[i + 2] = Math.min(255, Math.round(small[i + 2] / a)); } }
  await sharp(small, { raw: { width: 512, height: 512, channels: 4 } }).png({ compressionLevel: 9 }).toFile(path.join(out, "brand/xavvi-mark.png"));
}

// favicon: real pixel grid of the logo, thresholded onto a 32x32 SVG
{
  const G = 28, OFF = 2;
  const reg = { left: Math.round(cx - 440), top: Math.round(cy - 440), width: 880, height: 880 };
  const { data } = await sharp(OPAQUE).extract(reg).resize(G, G, { kernel: "lanczos3" }).greyscale().raw().toBuffer({ resolveWithObject: true });
  const lum = (h) => { const n = parseInt(h.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); };
  const thr = (lum(LIME) + lum(INK)) / 2;
  let rects = "";
  for (let y = 0; y < G; y++) {
    let x = 0;
    while (x < G) {
      if (data[y * G + x] < thr) { let e = x; while (e < G && data[y * G + e] < thr) e++; rects += `<rect x="${x + OFF}" y="${y + OFF}" width="${e - x}" height="1"/>`; x = e; } else x++;
    }
  }
  fs.writeFileSync(path.join(out, "favicon.svg"), `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" shape-rendering="crispEdges"><rect width="32" height="32" rx="6" fill="${LIME}"/><g fill="${INK}">${rects}</g></svg>\n`);
}

// font
fs.copyFileSync(path.join(root, "node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2"), path.join(out, "assets/dm-sans.woff2"));

// ---- css + js ----
let css = (await transform(tokens + "\n" + rd("src/styles.css"), { loader: "css", minify: true })).code;
// Test-only: XAVVI_FORCE_RM=1 builds a copy where the reduced-motion rules always apply (the browser pane cannot emulate the media feature).
const FORCE_RM = process.env.XAVVI_FORCE_RM === "1";
if (FORCE_RM) css = css.replaceAll("@media (prefers-reduced-motion:reduce)", "@media all").replaceAll("@media (prefers-reduced-motion:no-preference)", "@media not all");
fs.writeFileSync(path.join(out, "assets/app.css"), css);
await esbuild({ entryPoints: [path.join(root, "src/main.js")], bundle: true, minify: true, format: "iife", target: "es2020", outfile: path.join(out, "assets/app.js"), define: { __REGISTER__: JSON.stringify(register) }, logLevel: "error" });

// ---- html fragments driven by the register ----
const X_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>';
const GH_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg>';
const social = (rec, name, svg) => {
  if (isStated(rec) && rec.url) {
    const h = handleOf(rec.url);
    return `<a class="soc" href="${esc(rec.url)}" target="_blank" rel="noopener noreferrer" aria-label="${name}${h ? " " + esc(h) : ""}">${svg}</a>`;
  }
  return `<span class="soc" role="img" aria-disabled="true" aria-label="${name} (not announced yet)">${svg}</span>`;
};
const socials = social(register.x, "X", X_SVG) + social(register.github, "GitHub", GH_SVG);

const caOn = isStated(register.ca) && !!register.ca.value;
if (caOn && !validCa(register.ca.value)) throw new Error("ca record is stated but not a valid base58 address");
const caBlockOf = (id) => caOn
  ? `<div class="ca"${id} data-state="stated" data-copied="false"><span class="ca-label">Contract address</span><button class="ca-btn" type="button" aria-label="Copy contract address"><span class="ca-value">${esc(register.ca.value)}</span><span class="ca-hint" aria-live="polite">Click to copy</span></button></div>`
  : `<div class="ca"${id} data-state="absent"><span class="ca-label">Contract address</span><span class="ca-btn" aria-disabled="true"><span class="ca-value">· · · · · · · · · · · · ·</span><span class="ca-hint">Not announced yet</span></span></div>`;
const caSlot = caBlockOf(' id="ca"');
const caBlock = caBlockOf("");
const tradeBtn = `<button class="btn btn-lime mag" id="trade" type="button" disabled aria-disabled="true">Open pair<small>${caOn ? "once a pair is listed" : "after the address is live"}</small></button>`;
const sCard = (rec, name, svg, noteAbsent) => (isStated(rec) && rec.url)
  ? `<a class="scard gb" data-reveal href="${esc(rec.url)}" target="_blank" rel="noopener noreferrer"><span class="scard-ic">${svg}</span><b>${name}</b><span>${esc(handleOf(rec.url) || rec.url)}</span></a>`
  : `<div class="scard" data-reveal aria-disabled="true"><span class="scard-ic">${svg}</span><b>${name} <em>not announced yet</em></b><span>${noteAbsent}</span></div>`;
const socialCards = sCard(register.x, "X", X_SVG, "No account is linked to this project. When one exists, this card becomes a link and shows its handle.") + sCard(register.github, "GitHub", GH_SVG, "No code organisation is linked yet. When one exists, this card becomes a link to it.");
const FAQ = [
  ["Is there a contract address yet?", caOn ? "Yes. It sits up top on every page and inside the token section, one click from your clipboard. Anything from another source is unrelated to this project." : "Not yet. The bar at the top of every page stays blank and inert until one is announced here. Treat any address from another source as unrelated to this project."],
  ["Why does the board list other tokens?", "Think of it as public context: Solana tokens attracting boost spend right now. Slot one stays reserved for Xavvi; everything below it is background."],
  ["Does Xavvi ever hold my keys?", "Nothing in this design asks for them. Keys remain wherever they were generated; our reviewer only sees draft payments plus whatever limits you wrote."],
  ["Is this finished software?", "No. This page sketches a direction in phases; every unfinished figure in our whitepaper reads as to be announced."],
  ["Where do the numbers come from?", "Public market feeds, polled roughly once per minute while this tab is visible. Should a feed drop, last-known numbers remain displayed beside a notice."],
  ["Is any of this financial advice?", "No. Numbers inform only, tokens swing hard, and nothing here recommends buying or selling."],
];
const faqHtml = FAQ.map(([q, a], i) => `      <div class="faq-item" data-reveal><h3><button class="faq-q" type="button" id="q${i}" aria-expanded="false" aria-controls="a${i}"><span>${q}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></h3><div class="faq-a" id="a${i}" role="region" aria-labelledby="q${i}"><div><p>${a}</p></div></div></div>`).join("\n");
const cells = (t) => ["price", "chg", "vol hide-m", "liq hide-m"].map((c) => `<span class="c ${c}" role="cell">${t}</span>`).join("");
const ownRow = caOn
  ? `<a class="row own spot" id="own-row" role="row" data-state="stated"><span class="rk" role="cell">1</span><span class="tk" role="cell"><span class="lg brandlogo"><img src="brand/xavvi-logo-96.png" alt="Xavvi logo" width="40" height="40"></span><span class="nm"><b>XAVVI</b><i>Loading</i></span></span>${cells("·")}</a>`
  : `<div class="row own" id="own-row" role="row" data-state="absent" aria-disabled="true"><span class="rk" role="cell">1</span><span class="tk" role="cell"><span class="lg brandlogo"><img src="brand/xavvi-logo-96.png" alt="Xavvi logo" width="40" height="40"></span><span class="nm"><b>XAVVI</b><i>Awaiting contract address</i></span></span>${cells("· · · · ·")}</div>`;
const skel = Array.from({ length: 9 }, (_, i) => `<div class="row" aria-hidden="true"><span class="rk">${i + 2}</span><span class="tk"><span class="sk circle"></span><span class="nm" style="flex:1"><span class="sk w1"></span></span></span><span class="c"><span class="sk w2"></span></span><span class="c"><span class="sk w3"></span></span><span class="c hide-m"><span class="sk w2"></span></span><span class="c hide-m"><span class="sk w2"></span></span></div>`).join("");
const tickSk = Array.from({ length: 10 }, () => '<span class="sk tk-sk"></span>').join("");

let html = rd("src/index.html")
  .replace("{{THEME}}", DEEP)
  .replace("{{CA_SLOT}}", caSlot)
  .replaceAll("{{SOCIALS}}", socials)
  .replace("{{OWN_ROW}}", ownRow)
  .replace("{{CA_BLOCK}}", caBlock)
  .replace("{{TRADE}}", tradeBtn)
  .replace("{{SOCIAL_CARDS}}", socialCards)
  .replace("{{FAQ}}", faqHtml)
  .replace("{{SKELETON_ROWS}}", skel)
  .replace('id="ticker"></div>', `id="ticker">${tickSk}</div>`);
if (FORCE_RM) html = html.replace("<head>", `<head>\n<script>(function(){var m=window.matchMedia;window.matchMedia=function(q){var r=m.call(window,q);if(/prefers-reduced-motion/.test(q)){return{matches:/reduce/.test(q),media:q,addEventListener:function(){},removeEventListener:function(){}}}return r}})()</script>`);
if (/\{\{[A-Z_]+\}\}/.test(html)) throw new Error("unreplaced placeholder in html");
fs.writeFileSync(path.join(out, "index.html"), html);

// ---- logo-in-dist guard ----
for (const f of ["brand/xavvi-logo-96.png", "brand/xavvi-logo-512.png", "brand/xavvi-mark.png", "favicon.svg"]) {
  if (!fs.existsSync(path.join(out, f))) throw new Error("missing in output: " + f);
}
if (!html.includes('src="brand/xavvi-logo-96.png"')) throw new Error("index.html does not reference the logo");
console.log(`built -> ${path.relative(root, out) || "."}  (ca ${caOn ? "stated" : "absent"}, x ${isStated(register.x) ? "stated" : "absent"}, github ${isStated(register.github) ? "stated" : "absent"})`);
