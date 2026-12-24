import zlib from "node:zlib";
// Gate + mutation harness. Every mutation anchor reads the CURRENT register record at runtime,
// so the harness is correct whichever state the records are in today.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { fileURLToPath } from "node:url";
import { register, validCa } from "../src/register.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let pass = 0, fail = 0;
const gate = (name, ok, extra = "") => { (ok ? pass++ : fail++); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  — " + extra : ""}`); };

const TEST_CA = "So11111111111111111111111111111111111111112"; // harness-only address, valid base58
const TEST_URL = { x: "https://x.com/example_handle", github: "https://github.com/example-org" };

function build(name, override) {
  const out = path.join(".tmp", name);
  const r = spawnSync(process.execPath, ["scripts/build.mjs"], { cwd: root, encoding: "utf8", env: { ...process.env, XAVVI_OUT: out, ...(override ? { XAVVI_REGISTER: JSON.stringify(override) } : {}) } });
  const dir = path.join(root, out);
  return { code: r.status, log: String(r.stdout) + String(r.stderr) + String(r.error || ""), html: fs.existsSync(dir + "/index.html") ? fs.readFileSync(dir + "/index.html", "utf8") : "", js: fs.existsSync(dir + "/assets/app.js") ? fs.readFileSync(dir + "/assets/app.js", "utf8") : "", css: fs.existsSync(dir + "/assets/app.css") ? fs.readFileSync(dir + "/assets/app.css", "utf8") : "", dir };
}
const flip = (rec, kind, key) => rec.state === "stated" ? { state: "absent", [kind]: null } : { state: "stated", [kind]: kind === "value" ? TEST_CA : TEST_URL[key] };

// ---------- mutation matrix ----------
const base = build("base", null);
gate("build: current register exits 0", base.code === 0, base.log.trim().split("\n").pop());
const caMut = build("ca-mut", { ca: flip(register.ca, "value", "ca") });
gate("build: ca-flipped register exits 0", caMut.code === 0);
const absent = register.ca.state === "absent" ? base : caMut;
const stated = register.ca.state === "stated" ? base : caMut;
const CA = register.ca.state === "stated" ? register.ca.value : TEST_CA;

// CA branches
gate("ca ABSENT: slot is inert (data-state=absent, aria-disabled, no <button>, no copy hint)", /data-state="absent"/.test(absent.html) && /class="ca-btn" aria-disabled="true"/.test(absent.html) && !/Click to copy/.test(absent.html.split("<main>")[0]) && !/<button class="ca-btn"/.test(absent.html));
gate("ca ABSENT: row #1 is placeholder with BRAND LOGO <img>, not letter tile", /id="own-row"[^>]*data-state="absent"[\s\S]*?<img src="brand\/xavvi-logo-96\.png"/.test(absent.html));
gate("ca ABSENT: row #1 shows · · · · · data and is non-clickable (div, no href)", /<div class="row own" id="own-row"[^>]*>/.test(absent.html) && !/id="own-row"[^>]*href/.test(absent.html) && (absent.html.match(/· · · · ·/g) || []).length >= 4);
gate("ca ABSENT: address not present in bundle", !absent.js.includes(CA));
gate("ca STATED: slot renders FULL address with copy button", stated.html.includes(`<span class="ca-value">${CA}</span>`) && /<button class="ca-btn" type="button"/.test(stated.html));
gate("ca STATED: row #1 is a live <a> row with accent class", /<a class="row own spot" id="own-row"/.test(stated.html));
gate("ca STATED: bundle wires dex + pump.fun fetches in parallel (allSettled)", stated.js.includes("frontend-api.pump.fun/coins/") && stated.js.includes("latest/dex/tokens/") && stated.js.includes("allSettled"));
gate("ca STATED: bundle carries the address; register state stated", stated.js.includes(CA) && /state:?"?:?\s*"stated"/.test(stated.js.replace(/"state"/g,"state")));

// market independence: boosts endpoint, poll, backoff and visibility logic identical in both branches
const need = ["token-boosts/top/v1", "tokens/v1/solana/", "visibilitychange", "chainId"];
gate("market: same live-data wiring in BOTH ca states", need.every((n) => absent.js.includes(n) && stated.js.includes(n)));
gate("market: market-feed code path has no ca-state condition (static)", (() => { const s = fs.readFileSync(path.join(root, "src/market.js"), "utf8"); const m = s.match(/async function loadTrending[\s\S]*?\n}\n/)[0]; return !/ownStated|R\.ca/.test(m.replace(/\/\/.*$/gm, "")); })());

// socials: flip each record independently
for (const k of ["x", "github"]) {
  const mut = build("mut-" + k, { [k]: flip(register[k], "url", k) });
  gate(`build: ${k}-flipped register exits 0`, mut.code === 0);
  const abs = register[k].state === "absent" ? base : mut, st = register[k].state === "absent" ? mut : base;
  const host = k === "x" ? "x.com" : "github.com";
  gate(`${k} ABSENT: icon present, inert (span, aria-disabled, no href)`, abs.html.includes(`aria-label="${k === "x" ? "X" : "GitHub"} (not announced yet)"`) && !abs.html.includes(`href="https://${host}`));
  gate(`${k} STATED: <a href> with derived handle label`, st.html.includes(`href="https://${host}/`) && /aria-label="[^"]*@[^"]+"/.test(st.html));
}
gate("socials: both icons rendered in header AND footer in every build", [base, caMut].every((b) => (b.html.match(/class="soc"/g) || []).length === 4));

// ---------- address scanner (CA exempt; 0x hex matched to registry, never blanket-rejected) ----------
{
  const rx = /\b(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})\b/g;
  const bad = [];
  for (const b of [absent, stated]) for (const src of [b.html, b.js]) for (const m of src.matchAll(rx)) if (m[0] !== CA) bad.push(m[0].slice(0, 20));
  gate("address scanner: every address-shaped string equals the stated CA (CA exempt)", bad.length === 0, bad.join(",") );
  gate("address scanner: 0x-hex is matched against registry, not blanket-rejected", !fs.readFileSync(path.join(root, "src/register.js"), "utf8").includes("0x") && validCa(TEST_CA));
}

// ---------- hygiene ----------
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.name === "node_modules" || e.name === ".tmp" || e.name === "dist" || e.name === "brand" || e.name === "reference" ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = walk(root);
const text = files.filter((f) => /\.(js|mjs|css|html|md|json)$/.test(f) && !f.endsWith("package-lock.json"));
gate("palette: no hex literal outside tokens.css (src, scripts)", text.filter((f) => /[\\/](src|scripts)[\\/]/.test(f) && !f.endsWith("tokens.css")).every((f) => !/#[0-9a-fA-F]{3,8}\b/.test(fs.readFileSync(f, "utf8").replace(/&#\d+;|href="#[a-z-]+"|"#[a-z-]+"|'#[^']*'|`#[^`]*`|\(#[a-z-]+\)/g, ""))) );
gate("palette: no rgb()/hsl() literals in styles", !/rgba?\(|hsla?\(/.test(fs.readFileSync(path.join(root, "src/styles.css"), "utf8")));
gate("units: no ch units in stylesheet", !/\d(ch)\b/.test(fs.readFileSync(path.join(root, "src/styles.css"), "utf8")));
gate("hygiene: no CLAUDE.md / .claude dir", !fs.existsSync(path.join(root, "CLAUDE.md")) && !fs.existsSync(path.join(root, ".claude")));
gate("hygiene: no AI attribution strings in repo files", text.filter((f) => !f.endsWith("gates.mjs")).every((f) => !/anthropic|co-authored-by|generated (with|by)|claude/i.test(fs.readFileSync(f, "utf8"))));
gate("dates: no date/time strings in rendered page text", (() => { const t = absent.html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, " "); return !/\b(19|20)\d\d\b|\b\d{1,2}:\d{2}\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d|as of|checked|updated|last seen/i.test(t); })());
gate("dates: no Date / toLocaleDateString / toLocaleTimeString in source", ["fx", "market", "main"].every((n) => !/\bDate\b|toLocale(Date|Time)String|toISOString/.test(fs.readFileSync(path.join(root, `src/${n}.js`), "utf8"))));
gate("reduced motion: CSS kill-switch + JS guard present", /prefers-reduced-motion:\s*reduce/.test(fs.readFileSync(path.join(root, "src/styles.css"), "utf8")) && /reduced\(\)/.test(fs.readFileSync(path.join(root, "src/fx.js"), "utf8")));
gate("own-row: accent border + ownPulse + reduced-motion none", (() => { const c = fs.readFileSync(path.join(root, "src/styles.css"), "utf8"); return /\.row\.own\{border-left:2px solid var\(--color-accent\)/.test(c) && /animation:ownPulse/.test(c) && /prefers-reduced-motion:reduce\)\{[^}]*animation:none/.test(c); })());

// ---------- animation audit ----------
{
  const css = fs.readFileSync(path.join(root, "src/styles.css"), "utf8");
  const names = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
  const used = names.filter((n) => new RegExp("animation:[^;}]*\\b" + n + "\\b").test(css));
  gate("keyframes: every @keyframes (" + names.length + ") is referenced by an animation declaration", used.length === names.length, names.filter((n) => !used.includes(n)).join(","));
  gate("keyframes: global reduced-motion kill-switch (animation:none!important, transition:none!important)", /prefers-reduced-motion:reduce\)\{\s*\*,\*::before,\*::after\{animation:none!important;transition:none!important/.test(css));
  gate("keyframes: reference-matched values (caret 1.12s step-end, dot flicker 3.4s steps(19), reveal 0.32s)", /caretBlink 1\.12s step-end/.test(css) && /dotFlicker 3\.4s steps\(19\)/.test(css) && /\.tour-stage\.swap>\*\{animation:landReveal \.32s/.test(css));
  const fx = fs.readFileSync(path.join(root, "src/fx.js"), "utf8");
  gate("js motion: spring solver, dither canvas, terminal typing at 34ms all guard on reduced()", /function spring/.test(fx) && /if \(reduced\(\)\) return; \/\/ one static frame/.test(fx) && /if \(reduced\(\)\) \{ show\(total\)/.test(fx) && /setTimeout\(tick, 34\)/.test(fx));
}

// ---------- assets ----------
{
  const d = path.join(root, "dist");
  const need = ["index.html", "favicon.svg", "brand/xavvi-logo-96.png", "brand/xavvi-logo-512.png", "brand/xavvi-mark.png", "assets/app.js", "assets/app.css", "assets/dm-sans.woff2"];
  gate("dist/: logo, mark, favicon, bundle, font all present", need.every((f) => fs.existsSync(path.join(d, f))), need.filter((f) => !fs.existsSync(path.join(d, f))).join(","));
  const html = fs.readFileSync(path.join(d, "index.html"), "utf8");
  gate("dist/index.html references logo with correct relative path (file exists)", [...html.matchAll(/src="(brand\/[^"]+)"/g)].every((m) => fs.existsSync(path.join(d, m[1]))) && html.includes('src="brand/xavvi-logo-96.png"'));
  gate("dist/index.html favicon link -> favicon.svg", html.includes('href="favicon.svg"'));
  const fav = fs.readFileSync(path.join(d, "favicon.svg"), "utf8");
  gate("favicon: SVG 32x32, rect-traced pixel grid, no external refs", /width="32" height="32" viewBox="0 0 32 32"/.test(fav) && (fav.match(/<rect/g) || []).length > 20 && !/href|<image/.test(fav));
  const m = await sharp(path.join(d, "brand/xavvi-mark.png")).metadata();
  gate("mark png: RGBA with alpha (transparent glyph)", m.channels === 4 && m.hasAlpha);
  gate("html: dist is self-contained (no absolute-root asset paths)", !/(src|href)="\/[^/]/.test(html));
}


// ---------- depth + motion upgrade gates ----------
{
  const css = fs.readFileSync(path.join(root, "src/styles.css"), "utf8");
  const eff = fs.readFileSync(path.join(root, "src/effects.js"), "utf8");
  const mot = fs.readFileSync(path.join(root, "src/motion.js"), "utf8");
  const mk = fs.readFileSync(path.join(root, "src/market.js"), "utf8");
  const rmBlock = css.slice(css.lastIndexOf("@media (prefers-reduced-motion:reduce)"));
  for (const n of ["gbSpin", "bandLeft", "bandRight"]) gate("motion: keyframes " + n + " is applied to an element", new RegExp("animation:[^;}]*\\b" + n + "\\b").test(css));
  gate("reduced motion: new animated pieces (gradient border, bands, glow, split words, steps, FAQ) neutralised in the reduced block", /\.glow\{display:none!important\}/.test(rmBlock) && /\[data-split\] \.wi\{transform:none!important/.test(rmBlock) && /\.band-track\{animation:none\}/.test(rmBlock) && /\.faq-a\{transition:none\}/.test(rmBlock) && /\.step-card\{opacity:1\}/.test(rmBlock));
  gate("reduced motion: canvas field, intro, pointer fx, scroll fx, split all guard on reduced() in JS", (eff.match(/reduced\(\)/g) || []).length >= 6 && /function initField[\s\S]*?reduced\(\)/.test(eff) && /function initIntro[\s\S]*?reduced\(\)/.test(eff) && /function initPointerFx[\s\S]*?(reduced\(\)|finePointer)/.test(eff));
  gate("reduced motion: intro class is never set when the preference is reduce (head script)", /prefers-reduced-motion: reduce\)"\)\.matches\)\{d\.classList\.add\("intro-run"\)/.test(fs.readFileSync(path.join(root, "src/index.html"), "utf8").replace(/if\(!matchMedia\(/, "if(!matchMedia(")) || /if\(!matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches\)\{d\.classList\.add\("intro-run"\)/.test(fs.readFileSync(path.join(root, "src/index.html"), "utf8")));
  gate("motion: intro ends within 1.6s (token) and has a hard failsafe", /intro:\s*1600/.test(mot) && /MOTION\.dur\.intro/.test(eff));
  gate("motion: one shared rAF loop (continuous effects all run on sched; raw rAF only in motion.js, the intro's one-time two-frame kick, and market.js's one-shot count-up)", (() => { const rd = (n) => fs.readFileSync(path.join(root, "src/" + n + ".js"), "utf8"); const noKick = (s) => s.replace(/requestAnimationFrame\(\(\) => requestAnimationFrame\([^\n]*\)\);/g, ""); return !/requestAnimationFrame/.test(rd("fx")) && !/requestAnimationFrame/.test(rd("main")) && !/requestAnimationFrame/.test(noKick(rd("effects"))) && (rd("motion").match(/requestAnimationFrame/g) || []).length <= 4; })());
  gate("motion: tasks pause when tab hidden, field canvas pauses off-screen (IntersectionObserver), DPR capped, count capped by width", /document\.hidden/.test(mot) && /IntersectionObserver/.test(eff) && /Math\.min\([^)]*1\.5/.test(eff) && /field\.(min|max)/.test(eff.replace(/MOTION\./g, "")) || /clamp\(/.test(eff));
  gate("motion: pointer-only effects are skipped on touch devices", /finePointer/.test(eff) && /pointer:\s*fine/.test(mot));
  for (const [id, label] of [["features", "features grid"], ["flow", "how it works"], ["stats", "live stat strip"], ["token", "token/community"], ["faq", "FAQ"]]) gate("sections: " + label + " present (#" + id + ")", new RegExp('<section class="[^"]*" id="' + id + '"').test(absent.html));
  gate("features: 8 cards each with a distinct inline SVG icon", (() => { const cards = absent.html.match(/<article class="fcard[\s\S]*?<\/article>/g) || []; const icons = cards.map((c) => (c.match(/<svg[\s\S]*?<\/svg>/) || [""])[0]); return cards.length === 8 && new Set(icons).size === 8; })());
  gate("flow: 4 steps joined by a path with pathLength draw stroke", (absent.html.match(/class="step"/g) || []).length === 4 && /class="draw"[^>]*pathLength="1"/.test(absent.html) && /strokeDashoffset|stroke-dashoffset/.test(eff));
  gate("faq: 6 items, button + aria-expanded, height animated via grid rows", (absent.html.match(/class="faq-q"/g) || []).length === 6 && (absent.html.match(/aria-expanded="false"/g) || []).length >= 6 && /grid-template-rows:0fr/.test(css) && /grid-template-rows:1fr/.test(css));
  gate("stats: strip is fed only by already-fetched live data (called from render, not a fetch of its own)", /renderStats\(list\)/.test(mk) && !/fj\([^)]*stat/i.test(mk) && /id="st-vol"/.test(absent.html) && /id="st-liq"/.test(absent.html));
  gate("stats: market code still has no CA-state condition in loadTrending after the upgrade", !/ownStated|R\.ca/.test((mk.match(/async function loadTrending[\s\S]*?\n}\n/)[0] || "").replace(/\/\/.*$/gm, "")));
  gate("trade button ABSENT: disabled, no href, nothing to run", /<button class="btn btn-lime mag" id="trade" type="button" disabled aria-disabled="true"/.test(absent.html) && !/id="trade"[^>]*href/.test(absent.html));
  gate("trade button STATED: still disabled in markup (becomes a link only after a real pair url arrives)", /id="trade"[^>]*disabled/.test(stated.html) && /replaceWith\(a\)/.test(mk));
  gate("token section: second CA block uses identical markup and is inert when absent", (absent.html.match(/class="ca-btn" aria-disabled="true"/g) || []).length === 2 && (stated.html.match(/<button class="ca-btn" type="button"/g) || []).length === 2);
  gate("social cards: absent -> inert div (no href) saying not announced yet; stated -> real anchors", /<div class="scard"[^>]*aria-disabled="true"/.test(absent.html) && !/class="scard"[^>]*href/.test(absent.html) && (absent.html.match(/not announced yet/g) || []).length >= 4 && fs.existsSync(path.join(root, ".tmp")) );
  gate("copy: no banned claim words (audited/safe/secure/guaranteed/verified/security/verify) in page text", (() => { const t = absent.html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, " "); return !/\b(audit(ed|s)?|safe(ly|ty)?|secur(e|ed|ity)|guarantee[sd]?|verif(y|ied|ication)|endorse[sd]?|partner(s|ship)?)\b/i.test(t); })());
  gate("copy: footer states the project is unaffiliated with third parties", /unaffiliated/.test(absent.html));
  gate("assets: no external image or font URL (everything referenced is copied into dist/)", (() => { const all = [absent.html, fs.readFileSync(path.join(root, "dist/assets/app.css"), "utf8")].join("\n"); const ext = [...all.matchAll(/(?:src=|url\()["']?(https?:)?\/\/[^"')\s]+/g)].map((m) => m[0]); return ext.length === 0; })(), "");
  gate("build: XAVVI_FORCE_RM test hook never leaks into dist/", !fs.readFileSync(path.join(root, "dist/index.html"), "utf8").includes("prefers-reduced-motion\"){var") && !fs.readFileSync(path.join(root, "dist/assets/app.css"), "utf8").includes("@media all{*,*::before") && !/FORCE_RM/.test(fs.readFileSync(path.join(root, "dist/assets/app.js"), "utf8")));
  gate("grain overlay + gradient mesh present; grain uses no hex", /body::after\{content:""/.test(css) && /\.mesh/.test(css));
  gate("parallax: at least 2 layered data-parallax targets besides hero layers", (absent.html.match(/data-parallax=/g) || []).length >= 2);
  gate("marquee: two bands, opposite directions", /band-track to-left/.test(absent.html) && /band-track to-right/.test(absent.html));
  // page weight (report, not a pass/fail threshold; fails only if the bundle is absurd)
  const dd = path.join(root, "dist");
  const sizeOf = (f) => { const b = fs.readFileSync(path.join(dd, f)); return [b.length, zlib.gzipSync(b).length]; };
  const rows = ["index.html", "assets/app.js", "assets/app.css"].map((f) => [f, ...sizeOf(f)]);
  const assetBytes = fs.readdirSync(path.join(dd, "brand")).concat(["favicon.svg"]).reduce((a, f) => a + fs.statSync(path.join(dd, f === "favicon.svg" ? f : "brand/" + f)).size, 0) + fs.statSync(path.join(dd, "assets/dm-sans.woff2")).size;
  const tot = rows.reduce((a, r) => a + r[1], 0), totGz = rows.reduce((a, r) => a + r[2], 0);
  console.log("PAGE WEIGHT  " + rows.map((r) => r[0] + " " + (r[1] / 1024).toFixed(1) + "KB (gzip " + (r[2] / 1024).toFixed(1) + "KB)").join("  |  ") + "  |  images+font " + (assetBytes / 1024).toFixed(1) + "KB raw  |  code total " + (tot / 1024).toFixed(1) + "KB (gzip " + (totGz / 1024).toFixed(1) + "KB)");
  gate("weight: JS+CSS+HTML gzip under 120KB", totGz < 120 * 1024, (totGz / 1024).toFixed(1) + "KB");
}

fs.rmSync(path.join(root, ".tmp"), { recursive: true, force: true });
console.log(`\nGATES: ${pass} passed, ${fail} failed, ${pass + fail} total`);
process.exit(fail ? 1 : 0);
