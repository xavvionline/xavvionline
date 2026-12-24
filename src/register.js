// Register — every external fact is exactly one record.
// state: "stated" | "absent" | "unconfirmed". Absent / unconfirmed records render inert.
export const register = {
  project: { state: "stated", name: "Xavvi", domain: "xavvi.online" },
  chain: { state: "stated", name: "Solana", network: "mainnet", rpc: "https://solana-rpc.publicnode.com" },
  ca: { state: "absent", value: null },
  x: { state: "absent", url: null },
  github: { state: "absent", url: null },
  market: {
    state: "stated",
    boosts: "https://api.dexscreener.com/token-boosts/top/v1",
    tokens: "https://api.dexscreener.com/tokens/v1/solana/",
    dex: "https://api.dexscreener.com/latest/dex/tokens/",
    pump: "https://frontend-api.pump.fun/coins/",
    pollMs: 60000,
    limit: 10,
  },
};

const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const isStated = (r) => !!r && r.state === "stated";
export const validCa = (v) => typeof v === "string" && B58.test(v);

// Link rule: store the URL, derive the handle. Unstated → no href at all.
export function handleOf(url) {
  try {
    const u = new URL(url);
    return "@" + u.pathname.split("/").filter(Boolean)[0];
  } catch {
    return null;
  }
}

// Optional override used only by the mutation harness / tests.
export function withOverride(json) {
  if (!json) return register;
  const o = JSON.parse(json);
  const out = { ...register };
  for (const k of Object.keys(o)) out[k] = { ...register[k], ...o[k] };
  return out;
}
