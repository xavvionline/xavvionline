# Xavvi

**Signatures built to outlast tomorrow's machines.**

[![Live site](https://img.shields.io/badge/live-xavvi.online)](https://xavvi.online)
[![Chain](https://img.shields.io/badge/chain-Solana)](https://solana.com)

| | |
|---|---|
| Chain | Solana mainnet |
| Contract address | `TBA` — placeholder until announced |
| Site | https://xavvi.online |

## Overview

Xavvi is a Solana token project built around one idea: a payment should be weighed by sealed hardware and the holder's own rules before anyone puts a name to it. This repository holds the public site and the long-form whitepaper.

## Features

- Contract-address slot pinned to the top of the page, click-to-copy, inert until the address is announced.
- Live Solana market board and ticker fed by public DEX data, independent of the contract-address state.
- Row #1 of the board is reserved for the Xavvi token: branded placeholder today, live data (DexScreener and pump.fun, fetched in parallel) once the address exists.
- Scroll reveals driven by a damped spring solver, hero parallax, spotlight hover, and a full reduced-motion fallback.
- A register of external facts (`src/register.js`): every record is `stated`, `absent` or `unconfirmed`, and anything not stated renders inert.

## Links

- Site: https://xavvi.online
- Whitepaper: [docs/whitepaper.md](docs/whitepaper.md)
- X: not announced yet
- GitHub organisation: not announced yet

## Develop

```bash
npm install
npm run build     # writes the deployable site to dist/
npm run gates     # build both branches, run the mutation harness
npm run serve     # static preview of dist/ on the port you pass as the 2nd arg (default 4173)
```

Colour literals live in `src/tokens.css` only. Deploy output is `dist/`.

## License

MIT — see [LICENSE](LICENSE).
