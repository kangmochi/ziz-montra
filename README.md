# Ziz | Composite Flow & Recipe Intelligence

Read-only analytics, flow reconciliation, and on-chain verification dashboard built for **Montra Holidays Track 03: Composites** on **Elysium (Chain ID `99901`)**.

- **Live App:** https://ziz-montra.vercel.app
- **Repository:** https://github.com/kangmochi/ziz-montra
- **Mode:** 100% read-only (live Montra public API + direct Elysium RPC, no wallet connection required)

## Why Ziz exists

Montra composites bundle multi-token portfolios into single in-kind ERC-20 tokens. Inspecting composites one page at a time makes three real questions hard to answer cleanly:

1. **Are primary share flows actually consistent, and which historical observations are trusted?**
2. **Which composites silently overlap on the same underlying contract addresses, and what are their aggregate contract holdings?**
3. **How much of each composite's supply sits in Uniswap v4 pools vs locked, creator, and other holders?**

Ziz brings all three views into one read-only terminal with strict data-honesty guardrails and live Elysium `99901` RPC verification on every refresh.

## What Ziz shows (Three Core Views + Provenance Rail)

1. **Flow & Pulse (`Primary Flow Reconciliation`, `Flagship Normalized NAV Race`, `Secondary Volume`):**
   - Dynamically ranks eligible liquid flagships from `/api/composites/config` (`minPoolDepthHype`, `value.trusted === true`, `barred !== true`) instead of hardcoding addresses.
   - Reconciles the 30-day (4-hour bucket) primary flow identity `sum(minted - redeemed) - delta(supply) = residual` in exact `BigInt` arithmetic, strictly separated from secondary Uniswap v4 volume (`volumeHype`).
   - Surfaces untrusted buckets explicitly (`isTrustedConsistent` vs arithmetic `isConsistent`) and defaults the Normalized NAV Race to **Trusted only** (`no forward-fill` on observed nulls) so untrusted buckets such as BEDROCK's historical gaps are never disguised as clean observations.
2. **Recipe & Overlap (`Address-Joined Overlap Matrix`, `Top Pairs Strip`, `Aggregate Contract Holdings Look-Through`, `Side-by-Side Compare`):**
   - Joins **core directory legs (`legs[]`)** strictly by lowercase contract address across all 51+ live composites, disambiguating colliding symbols and applying the `sharedCount >= 2` filter consistently across both the matrix and the top-pairs strip.
   - Computes **Aggregate Contract Holdings Look-Through** via exact rational decimal arithmetic over display-only API prices, separating `trustedTotalUsd` (`trustedValuedCount`) from `untrustedTotalUsd` (`untrustedPricedCount`), excluding unpriced legs rather than zero-filling, and never double-counting `rewardsInside`.
   - Compares 2 to 4 flagships side-by-side on shared legs, pool depth, and holders.
3. **Markets & Supply (`Pool vs Other Holders Supply Split`, `Full Composite Directory`, `Read-Only Wallet Exposure Lookup`):**
   - Breaks down supply using Montra API holder labels into `Pool` (Uniswap v4 pools), `Locked / Dead`, `Creator`, and `Other holders`, exposing signed `unaccountedWei` and strict dust (`balanceWei < 1e15`, i.e. `< 0.001 share`) without hiding balances.
   - Lists every composite in the live directory with eligibility status (`Eligible`, `Low depth`, `Untrusted`, `Barred`, `No pool`).
   - Lets anyone paste any `0x` address (or inspect Montra's public curator read-only) to separate `Held now` vs `Created` exposure without fabricating PnL or APY.
4. **Snapshot Provenance & Live RPC Rail:**
   - Displays chain ID (`Elysium 99901`), local fetch timestamp, `asOfBlock`, indexer lag blocks, `API mixed snapshot` disclosure, duplicate pagination counter, and direct read-only RPC status (`Registry -> Factory -> isComposite -> assets() -> claimMask() -> previewRedeem(1e18)`).

## Quick 60-second judge walkthrough

1. Open **https://ziz-montra.vercel.app** (no wallet connection needed).
2. On **Flow & Pulse**, compare `BEDROCK` (warning badge showing arithmetic residual `0` alongside untrusted buckets) with `ELON` (green `API bucket consistency` badge), then toggle **Trusted only** on the Normalized NAV Race chart.
3. Switch to **Recipe & Overlap**, click any highlighted overlap cell, toggle `sharedCount >= 2`, and inspect the **Aggregate Contract Holdings Look-Through** trusted vs untrusted breakdown.
4. Switch to **Markets & Supply**, review the Pool vs Other holders supply split, filter the 51+ composite directory, and click **Inspect Montra Curator (Read-Only)** to test wallet lookup.
5. Check the **Snapshot Provenance** rail on the right to verify live block height and direct Elysium `99901` RPC verification.

## Verification evidence

Verified against live Montra API and Elysium `99901` RPC (run the commands below to reproduce live):

| Command | Result |
|---|---|
| `npm run typecheck` | **PASS (0 errors)** |
| `npm test` | **PASS (13/13 regression & unit test groups)** |
| `npm run build` | **PASS (Next.js 15 production build)** |
| `npm run verify:live` | **PASS (23/23 live checks across `7d` + `30d` flow, overlap, look-through, supply split, wallet lookup, and direct RPC + API `assets()` parity on all 4 eligible flagships)** |
| `npm audit` | **PASS (0 known vulnerabilities)** |

Live verification dynamically selects eligible flagships (`BEDROCK`, `MEGACAP`, `COMPUTE`, `ELON` on the current snapshot) from `/api/composites/config`. RPC checks are read-only data verification, **not** a smart-contract security audit, write-transaction proof, or price oracle guarantee.

## Architecture & public endpoints

```text
Next.js 15 App Router UI (src/app/* & src/components/*)
        |  Flow & Pulse · Recipe & Overlap · Markets & Supply · Provenance Rail
        |
        +-- montra-api.ts --> public Montra API (config / composites / series / detail / holders / wallets)
        +-- math.ts --------> exact BigInt, decimal-string, rational USD helpers
        +-- rpc.ts ---------> read-only viem client (primary RPC -> fallback RPC)
        |                     Elysium 99901: Registry -> Factory -> Composite
        +-- types.ts -------> shared serializable contracts
```

Public endpoints and pinned registry:

- **Primary RPC:** `https://rpc.elysium.kinetiq.xyz`
- **Fallback RPC:** `https://rpc.montramarkets.xyz`
- **Explorer:** `https://elysium.kinetiq.xyz`
- **Public API:** `https://api.montramarkets.xyz`
- **Pinned Registry:** `0xF1E2FA75422F889e565F3142bdbf60B28dce2aa7`

Factory lookup uses right-padded `bytes32`:

```ts
registry.get(stringToHex("compositeFactory", { size: 32 }))
```

All wei and base-unit quantities remain integer strings or `bigint` during computation. `decimalToBaseUnits` throws on precision loss instead of silently rounding, and `formatWei` / `formatTokenUnits` format without passing through IEEE-754 `Number`.

## Stack & project structure

- **Framework:** Next.js `15.5.31` (App Router), React `19.3.1`, TypeScript `5.9.3`
- **Styling & Charts:** Tailwind CSS `4.3.5` (`@tailwindcss/postcss`), PostCSS `8.5.35`, Recharts `3.11.3`, `lucide-react` `1.95.0`
- **Chain Client:** `viem` `2.58.15` (read-only `createPublicClient` with RPC failover)

```text
.
├── package.json / package-lock.json
├── next.config.ts / next-env.d.ts / tsconfig.json
├── tailwind.config.ts / postcss.config.mjs
├── src/
│   ├── app/
│   │   ├── globals.css
│   │   ├── icon.svg
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── ziz-dashboard.tsx
│   │   ├── flow-pulse.tsx
│   │   ├── recipe-overlap.tsx
│   │   ├── markets-supply.tsx
│   │   ├── provenance-rail.tsx
│   │   └── ui.tsx
│   └── lib/
│       ├── constants.ts
│       ├── types.ts
│       ├── math.ts
│       ├── montra-api.ts
│       └── rpc.ts
├── scripts/
│   ├── test-unit.mjs
│   └── verify-live.mjs
└── README.md
```

## Run locally

```bash
npm install
npm run typecheck
npm test
npm run build
npm run verify:live
npm audit
npm run dev
```

- `npm test` runs offline against deterministic mocked responses and covers cursor pagination dedupe, exact flow accounting (`residual == 0` and non-zero), null/untrusted handling, lowercase address overlap joins, trusted vs untrusted look-through, rewards exclusion, strict dust/pool supply split, held-vs-created wallet parsing, registry key encoding, and primary-to-fallback RPC failover.
- `npm run verify:live` queries the live public Montra API and Elysium `99901` RPC and exits non-zero on any mismatch, residual failure, or malformed payload.

## Scope boundaries & data limits

- **Read-only by design:** Ziz intentionally omits wallet signing, transaction execution, quote routing, harvest automation, alert bots, and fabricated PnL/APY metrics.
- **Mixed-time snapshot:** API endpoints and direct RPC calls may resolve at slightly different blocks; the Provenance Rail explicitly labels every load as `API mixed snapshot` and does not persist across reloads.
- **Display-only USD prices:** USD values come from Montra's public API and are not on-chain oracle feeds.
- **Directory legs vs reward assets:** The overlap matrix joins core directory legs (`legs[]`). For composites accruing rewards, on-chain `assets()` can include additional reward legs (visible in Aggregate Contract Holdings Look-Through).
- **No synthetic chart fills:** Observed NAV and supply charts leave missing buckets empty (`null`); any accounting forward-fill is tracked separately and downgrades consistency badges to warning.
- **`Other holders` label semantics:** Represents holders without `pool`, `locked`, or `creator` API labels and can include EOAs, smart contracts, or other composites.
