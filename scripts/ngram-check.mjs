// Usage: node scripts/ngram-check.mjs <reference-text-dir>  — prints shared word bigrams between page copy and reference copy.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const dir = process.argv[2];
const strs = (t) => [...t.matchAll(/`([^`$]{3,})`|"([^"]{4,})"/g)].map((m) => m[1] || m[2]).filter((s) => /\s/.test(s) && !/^[\w./:#?=&@-]+$/.test(s));
const words = (s) => s.toLowerCase().replace(/[’']/g, "'").match(/[a-z']+/g) || [];
let ref = [];
for (const f of fs.readdirSync(dir).filter((f) => /\.(js|html)$/.test(f))) { const t = fs.readFileSync(path.join(dir, f), "utf8"); ref.push(...(f.endsWith(".html") ? [t.replace(/<[^>]+>/g, " ")] : strs(t))); }
const bg = new Set();
for (const s of ref) { const w = words(s); for (let i = 0; i < w.length - 1; i++) bg.add(w[i] + " " + w[i + 1]); }
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let page = fs.readFileSync(path.join(root, "src/index.html"), "utf8").replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, " ");
const main = fs.readFileSync(path.join(root, "src/main.js"), "utf8");
page += " . " + [...main.matchAll(/(?:t|b|h|n): "([^"]+)"|\["([^"]+)", "([^"]+)"\]/g)].map((m) => m.slice(1).filter(Boolean).join(" . ")).join(" . ");
page += " . " + [...fs.readFileSync(path.join(root, "src/index.html"), "utf8").matchAll(/content="([^"]+)"/g)].map((m) => m[1]).join(" . ");
for (const f of ["src/market.js", "scripts/build.mjs"]) page += " . " + [...fs.readFileSync(path.join(root, f), "utf8").matchAll(/["`]([A-Za-z][^"`$<>{}]{5,})["`]/g)].map((m) => m[1]).join(" . ");
const sentences = page.split(/[.!?\n]+/).map((s) => s.trim()).filter(Boolean);
let n = 0;
for (const s of sentences) { const w = words(s); const h = []; for (let i = 0; i < w.length - 1; i++) if (bg.has(w[i] + " " + w[i + 1])) h.push(w[i] + " " + w[i + 1]); if (h.length) { n += h.length; console.log(`[${h.join(" | ")}]  ←  ${s}`); } }
console.log("shared bigrams:", n);
process.exit(n ? 1 : 0);
