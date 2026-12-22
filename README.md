# Ziz — Composite Flow & Recipe Intelligence

Read-only analytics & flow reconciliation dashboard untuk **Montra Holidays Track 03: Composites** pada jaringan **Elysium (Chain ID `99901`)**.

Live deployment: **https://ziz-montra.vercel.app**

Ziz berfokus pada tiga sudut analitik lintas-composite dengan transparansi kualitas data penuh:
1. **Feed Flow Reconciliation & NAV Race (`Flow & Pulse`)**: Memeriksa identitas akuntansi feed (`Σ(minted - redeemed) - Δsupply = residual`) pada jendela `30d` (bucket 4 jam) secara terpisah dari volume secondary (`volumeHype`), dengan toggle **Trusted only** pada NAV Race agar bucket `trusted=false` tidak tampil seperti observasi trusted.
2. **Address-Joined Recipe Overlap & Aggregate Holdings Look-Through (`Recipe & Overlap`)**: Matriks irisan **core directory legs (`legs[]`)** lintas 51+ composite berdasarkan alamat kontrak lowercase (default filter `sharedCount ≥ 2`, disambiguasi simbol duplikat), dilengkapi **Aggregate Contract Holdings Look-Through** (aritmetika rasional exact atas harga API *display-only*, memisahkan leg `trusted` vs `untrusted`, tanpa double-count `rewardsInside`) dan perbandingan 2–4 flagship side-by-side.
3. **Pool vs Other Holders Supply Split (`Markets & Supply`)**: Memisahkan distribusi supply antara Uniswap v4 pools (sekitar ~96%–99% pada snapshot 22 Des 2026), `Locked / Dead`, `Creator`, dan `Other holders` (sesuai label API Montra), menampilkan `unaccountedWei` dan strict dust (`< 0.001 share`), direktori penuh, serta read-only Wallet Exposure Lookup (`Held now` vs `Created`).

Setiap tampilan disertai **Snapshot Provenance & Live RPC Rail** (`API mixed snapshot`, tidak dipersist antar-reload) plus verifikasi read-only langsung ke Elysium `99901` RPC.

## Verification evidence

Hasil verifikasi pada snapshot 22 Desember 2026 (live data dapat berubah; jalankan ulang sebelum dipakai sebagai bukti baru):

| Command | Result |
|---|---|
| `npm run typecheck` | **PASS — 0 error** |
| `npm test` | **PASS — 13/13 regression groups** |
| `npm run build` | **PASS — Next.js 15 production build** |
| `npm run verify:live` | **PASS — 23/23 checks**, mencakup flow `7d` & `30d` plus direct read-only RPC & kecocokan `assets()` API vs on-chain untuk 4 flagship |
| `npm audit` | **PASS — 0 known vulnerabilities** (info/low/moderate/high/critical) |

Live run terakhir memilih `BEDROCK`, `MEGACAP`, `COMPUTE`, dan `ELON` dari eligibility config, bukan dari daftar address yang di-hardcode. RPC yang diverifikasi adalah registry, factory, `assets()`, `claimMask()`, dan `previewRedeem(1e18)` pada Elysium `99901`. Ini adalah verifikasi data/read-only, **bukan audit keamanan smart contract**, bukti transaksi write, atau jaminan harga.

## Stack dan file ownership

- Next.js **15.5.31**, App Router configuration, TypeScript **5.9.3**, React **19.3.1**.
- Tailwind CSS **4.3.5** melalui `@tailwindcss/postcss`; PostCSS **8.5.35** di-pin juga melalui `overrides` agar transitive dependency lama tidak mempertahankan advisory.
- `viem` **2.58.15**, `lucide-react` **1.95.0**, `recharts` **3.11.3**.
- `tsx` hanya dipakai agar script `.mjs` dapat menjalankan module TypeScript secara langsung.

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

## Architecture

```text
Next.js 15 App Router UI (src/app/* & src/components/*)
        │  Flow & Pulse · Recipe & Overlap · Markets & Supply · Provenance Rail
        │
        ├── montra-api.ts ──> public Montra API (directory/config/series/detail/holders/wallet)
        ├── math.ts ────────> exact BigInt, decimal-string, rational USD helpers
        ├── rpc.ts ────────> read-only viem client ──> primary RPC ──> fallback RPC
        │                     Elysium 99901: Registry → Factory → Composite
        └── types.ts ───────> shared serializable contracts
```

Endpoint publik yang dipakai:

- RPC utama `https://rpc.elysium.kinetiq.xyz`; fallback `https://rpc.montramarkets.xyz`.
- Explorer `https://elysium.kinetiq.xyz`.
- API `https://api.montramarkets.xyz`.
- Registry `0xF1E2FA75422F889e565F3142bdbf60B28dce2aa7`.

Semua nilai wei/base-unit yang melintasi API publik disimpan sebagai **string integer** atau `bigint` selama perhitungan. `number` hanya dipakai untuk block/timestamp/bps yang aman dan untuk boundary tampilan USD. Helper `decimalToBaseUnits` menolak kehilangan presisi alih-alih membulatkan diam-diam; `formatWei` dan `formatTokenUnits` tidak melalui `Number`.

## Data contracts dan provenance

`src/lib/types.ts` mengekspor `ProvenanceManifest`, `CompositeCard`, `FlagshipEligibility`, `DirectorySnapshot`, `SeriesBucket`, `FlowReconciliation`, `OverlapPair`, `LookThroughLeg`, `RecipeLookThrough`, `SupplySplit`, `WalletExposure`, dan `RpcVerification`, beserta tipe pendukungnya.

Setiap snapshot API membawa manifest dengan label literal **`API mixed snapshot`**. `sourceUrls` mencatat endpoint yang benar-benar dipanggil, `fetchedAt` adalah waktu fetch lokal, dan `duplicateAddressCount` menghitung baris duplikat yang dibuang. Bila config tersedia, `asOfBlock` memakai `scannedTo` dan `indexerLagBlocks = head - scannedTo`; bila suatu endpoint tidak menyediakan block, field terkait bernilai `null`, bukan nol pura-pura.

API dan RPC adalah snapshot yang dapat berasal dari block berbeda. Manifest tidak boleh dibaca sebagai bukti bahwa harga API, holder API, dan state on-chain diambil atomik pada block yang sama.

### Directory dan flagship

`fetchDirectorySnapshot()`:

1. Membaca `/api/composites/config` untuk `minPoolDepthHype`, `factory`, `head`, dan `scannedTo`.
2. Membaca `/api/composites?show=all&limit=100` dan halaman berikutnya dengan parameter `cursor` sampai `next === null`.
3. Men-dedupe address dengan `address.toLowerCase()`; kejadian cursor inklusif yang mengulang baris tidak menambah kartu atau supply.
4. Memberi setiap kartu satu baris `eligibility` dan mengembalikan `flagships` yang eligible, diurutkan berdasarkan `heldUsd` descending lalu address.

Eligibility dashboard saat ini bersifat eksplisit dan dinamis: pool dan `depthHype` harus ada, depth **≥ config minimum**, `value.trusted === true`, dan `barred !== true`. Indexer lag dilaporkan tetapi tidak dijadikan threshold tersembunyi. Ini bukan status “flagship” dari registry on-chain atau endorsement aset.

### Flow reconciliation

`fetchFlowReconciliation(address, range)` membaca `/api/composites/{address}/series?range=7d|30d`. Point pertama adalah **opening baseline**: 169 point hourly merepresentasikan 168 interval. Karena itu flow dan volume dijumlahkan dari index 1, sementara delta supply memakai baseline index 0:

```text
flowPoints     = points[1..]
netFlowWei     = Σ (mintedWei - redeemedWei) over flowPoints
supplyDeltaWei = supplyWei[last] - supplyWei[first]
residualWei    = netFlowWei - supplyDeltaWei
isConsistent   = points.length > 1 && residualWei == 0
windowVolumeHypeWei = Σ volumeHypeWei over flowPoints
```

Semua operand di atas adalah `BigInt`; residual bertanda disimpan sebagai string exact. `isConsistent` hanya menyatakan kecocokan aritmetika feed, bukan kebenaran ekonomi atau kelengkapan indexer.

Null handling dibuat terpisah agar tidak menciptakan observasi palsu:

- `minted`, `redeemed`, dan `volumeHype` yang null/missing diisi **zero** untuk accounting.
- Supply null di-forward-fill dari supply sebelumnya; leading null memakai supply dikenal pertama dan tetap ditandai. `supplyWasForwardFilled` dan `supplyForwardFilledCount` membuat imputasi terlihat.
- `pool` dan `premiumBps` null tetap null pada field observasi. `poolForwardFilled`/`premiumBpsForwardFilled` hanya membawa observasi terakhir untuk display; bila belum ada observasi, hasilnya tetap null.
- `nullPoolBuckets`, `nullPremiumBuckets`, dan `untrustedBuckets` berisi timestamp bucket yang terdampak; manifest juga menyediakan count-nya.

### Recipe overlap

`computeRecipeOverlap(composites, minShared = 2)` melakukan unordered pair join **strictly by lowercase contract address**, bukan symbol. Default dua shared leg mencegah klon yang hanya berbagi WHYPE mendominasi hasil; tidak ada pengecualian symbol WHYPE yang tersembunyi.

Untuk setiap address yang shared:

```text
sharedMinWeightBps = Σ min(weightA_bps, weightB_bps)
dotBps             = floor(Σ (weightA_bps × weightB_bps) / 10000)
```

`sharedAddresses` dan `sharedSymbols` disertakan untuk audit/display. Pair dengan `sharedCount < minShared` dibuang. Duplicate leg address pada input API yang malformed tidak dihitung dua kali; recipe on-chain yang valid seharusnya unik.

### Recipe look-through

`fetchRecipeLookThrough(address)` membaca `/api/composites/{address}` dan hanya menjumlahkan `recipe` (fallback `legs` bila field recipe tidak ada):

```text
legValueUsd = balanceWei / 10^decimals × usd   jika usd != null
lookThroughTotalUsd = Σ legValueUsd yang berhasil dihitung
```

Perhitungan memakai rational decimal exact dan juga mengembalikan `lookThroughTotalUsdExact`; field number adalah boundary display. `pricedCount` menghitung leg dengan USD tersedia, `valuedCount` menghitung yang benar-benar berhasil dihitung, dan `allPriced` berarti seluruh leg mempunyai USD. Leg unpriced **dikecualikan**, tidak dianggap bernilai nol. `rewardsInside` hanya dihitung sebagai `rewardsInsideCount` metadata dan **tidak pernah ditambahkan lagi** ke total, sehingga tidak double-count.

### Supply split

`fetchSupplySplit(address)` membaca `/api/composites/{address}/holders?limit=100` (dan cursor bila ada), lalu membuat kategori yang saling eksklusif:

1. `locked`: label `locked`, zero address, atau `0x...dead`.
2. `pool`: label `pool`/`pools` atau PoolManager yang dikenal.
3. `creator`: label `creator` atau address creator bila disediakan response.
4. `wallet`: seluruh holder lainnya, termasuk dust yang ditandai.

Dust adalah flag strict **`balanceWei < 1e15`**, bukan kategori yang menghilangkan saldo dari total. `poolPct`, `lockedPct`, `creatorPct`, dan `walletFloatPct` dihitung sebagai `categoryWei × 100 / totalSupplyWei`; pembulatan enam desimal hanya terjadi pada output persen. `classifiedSupplyWei` dan signed `unaccountedWei` mengekspos bila response holder tidak mencakup seluruh supply.

### Wallet exposure

`fetchWalletExposure(wallet)` membaca `/api/wallets/{wallet}/composites`. `held[]` dan `created[]` diparse independen; composite yang sama boleh muncul di keduanya dan tidak saling menghapus. `currentHeldUsd` adalah jumlah nilai USD yang tersedia pada baris held, sedangkan `missingUsdCount` menunjukkan berapa nilai yang tidak tersedia. **Tidak ada PnL, return, atau retention yang dihitung/diklaim.**

## Direct Elysium RPC verification

`verifyCompositeOnChain(address, expectedFactory?)` menggunakan `createPublicClient` dengan `fallback` dari RPC utama ke fallback. Semua operasi adalah read-only (`eth_chainId`, `eth_blockNumber`, dan `eth_call`); tidak ada private key, wallet, state override, atau transaction submission.

Registry Montra adalah address book ber-key bytes32. Factory composite dibaca dengan:

```ts
registry.get(stringToHex("compositeFactory", { size: 32 }))
```

Key adalah string **right-padded bytes32**, bukan `keccak256(string)` dan bukan getter `compositeFactory()` yang tidak ada pada registry ini. Factory hasil registry kemudian dipakai untuk `isComposite(address)`. Jika live verifier memberi `expectedFactory` dari config API, `registryMatch` juga membandingkan keduanya case-insensitively.

Setelah block terkini dibaca, registry/factory/composite calls memakai block number tersebut. Hasil `claimMask` dan array `previewRedeemOneShare` dikembalikan sebagai string uint256 exact; `assets` dinormalisasi lowercase. `ok` hanya true bila chain ID, block, registry, factory recognition, assets, claimMask, preview, panjang array, dan error list semuanya valid.

## Run

```bash
npm install
npm run typecheck
npm test
npm run build
npm run verify:live
npm audit
npm run dev
```

`npm test` memakai mock fetch dan tidak membutuhkan jaringan. Test mencakup pagination/dedupe, baseline dan residual exact (zero maupun non-zero), null handling, address-joined overlap dan multi-leg filter, look-through/rewards exclusion, dust/pool supply split, held-vs-created wallet parser, registry key, decimal formatting, serta failover RPC primary → fallback dengan URL responder yang dilaporkan.

`npm run verify:live` membutuhkan akses internet ke API dan RPC publik. Script memilih empat flagship eligible terbaru, memeriksa flow/recipe/supply mereka, overlap directory, wallet exposure, dan direct RPC untuk setiap flagship. Kegagalan network, mismatch registry, residual non-zero, atau response malformed membuat exit code non-zero; script tidak mengubah data agar terlihat lulus.

## Anti-duplication & Scope Boundaries

Ziz adalah proyek analitik read-only independen yang berfokus pada **overlap graph berbasis alamat kontrak**, **rekonsiliasi identitas flow feed**, dan **audit provenance snapshot**. Ziz sengaja tidak memuat fitur eksekusi transaksi, wallet connection, quote comparator, harvesting/rescue router, alert bot, maupun klaim PnL/APY.

## Limits

- API publik adalah input untrusted dan mixed-time snapshot; harga USD dari API bersifat *display-only* dan bukan oracle on-chain.
- Matriks overlap menggunakan **core directory legs (`legs[]`)** dari endpoint directory; untuk composite yang mengakruasi reward (17/51 pada snapshot), `assets()` on-chain dapat memuat leg reward tambahan (lihat Aggregate Holdings Look-Through untuk daftar `recipe` penuh).
- Observed NAV & supply chart tidak melakukan forward-fill atas bucket `null`; imputasi accounting (jika ada) ditandai terpisah dan menurunkan status badge menjadi warning.
- Look-through memisahkan leg `trusted` vs `untrusted`, mengecualikan leg unpriced, dan menampilkan nilai **aggregate holdings kontrak** (bukan nilai per share).
- Kategori `Other holders` merujuk pada holder tanpa label `pool`/`locked`/`creator` di API Montra dan dapat mencakup EOA, smart contract, maupun composite lain.
- Snapshot Provenance hanya berlaku untuk snapshot sesi saat ini (tidak disimpan di database atau `localStorage`).
- Public RPC dapat rate-limit; fallback mengurangi kegagalan transport tetapi tidak membuat data API + RPC menjadi atomic pada satu block.
