import { initReveal, initProgress, initSpotlight, initParallax, initDither, initTerminal } from "./fx.js";
import { startMarket } from "./market.js";
import { applyTokens } from "./motion.js";
import { initIntro, initSplit, initField, initPointerFx, initScrollFx, initPause, initFaq } from "./effects.js";

const R = __REGISTER__;
applyTokens();
document.documentElement.classList.add("rv-ready");

/* CA slot: copy with feedback; inert unless the register says stated */
document.querySelectorAll("button.ca-btn").forEach((caBtn) => {
  if (!(R.ca.state === "stated" && R.ca.value)) return;
  const hint = caBtn.querySelector(".ca-hint");
  const root = caBtn.closest(".ca");
  let t = 0;
  caBtn.addEventListener("click", async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(R.ca.value); ok = true; } catch {
      const ta = document.createElement("textarea"); ta.value = R.ca.value; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select(); try { ok = document.execCommand("copy"); } catch {} ta.remove();
    }
    hint.textContent = ok ? "Copied" : "Press Ctrl+C to copy";
    root.dataset.copied = String(ok);
    clearTimeout(t);
    t = setTimeout(() => { hint.textContent = "Click to copy"; root.dataset.copied = "false"; }, 1800);
  });
});

/* tabs */
const TABS = [
  { t: "Understand first, approve second.", b: "Each transfer gets restated in everyday language and measured versus owner-defined caps, so approval screens reveal purpose rather than hex.", h: "Shield checklist", l: [["Payee is whitelisted", "Strangers get parked"], ["Sum stays under the cap", "Big moves earn a second look"], ["Fee looks sensible", "Odd fees surface first"]], n: "Limits remain owner-held throughout." },
  { t: "Give bots a short leash.", b: "Automated wallets can draft transfers, yet spending caps and allowed recipients stay in human hands.", h: "Agent limits", l: [["Pick a daily cap", "Hard stop, no exceptions"], ["Name allowed recipients", "Everything else is refused"], ["Hold the unusual", "A person decides the rest"]], n: "The bot proposes. Hardware disposes." },
  { t: "Keep evidence that replays.", b: "Each approved transfer can leave behind a sealed record that explains exactly why it passed.", h: "Receipt flow", l: [["Save the record", "Never leaves local storage"], ["Cross-check onchain", "Compare against ledger data"], ["Share with a counterparty", "Proof without exposing keys"]], n: "Records are optional and stay local unless exported." },
  { t: "Embed it inside any app.", b: "Builders get small, typed building blocks rather than a whole platform to adopt.", h: "Toolkit steps", l: [["Install one package", "No account, no dashboard"], ["Write the limits", "Plain objects, plain checks"], ["Launch the approval view", "Bring custom styling"]], n: "Tooling arrives after the whitepaper phase." },
  { t: "Hold, watch and weigh in.", b: "Holders track progress openly, using the live board as an early lens.", h: "Community path", l: [["Follow the board", "Rank and movement, live"], ["Study the whitepaper", "Vision and phases, kept in git"], ["Join when channels open", "Links appear here once confirmed"]], n: "Nothing is linked until it is real." },
];
const tabs = [...document.querySelectorAll(".tabs button")];
const stage = document.getElementById("panel");
function setTab(i, focus) {
  tabs.forEach((b, n) => { b.setAttribute("aria-selected", String(n === i)); b.tabIndex = n === i ? 0 : -1; });
  stage.setAttribute("aria-labelledby", "tab-" + i);
  const d = TABS[i];
  document.getElementById("t-title").textContent = d.t;
  document.getElementById("t-body").textContent = d.b;
  document.getElementById("s-title").textContent = d.h;
  document.getElementById("s-list").innerHTML = d.l.map(([a, s]) => `<li>${a}<small>${s}</small></li>`).join("");
  document.getElementById("s-note").textContent = d.n;
  stage.classList.remove("swap"); void stage.offsetWidth; stage.classList.add("swap");
  if (focus) tabs[i].focus();
}
tabs.forEach((b, i) => {
  b.addEventListener("click", () => setTab(i));
  b.addEventListener("keydown", (e) => {
    const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (k) { e.preventDefault(); setTab((i + k + tabs.length) % tabs.length, true); }
  });
});
setTab(0);

initIntro();
initSplit();
initReveal();
initProgress();
initSpotlight();
initParallax();
initDither();
initTerminal();
initField();
initPointerFx();
initScrollFx();
initPause();
initFaq();
startMarket();
