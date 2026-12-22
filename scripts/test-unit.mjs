import assert from "node:assert/strict";
import { register } from "tsx/esm/api";

register();

const math = await import("../src/lib/math.ts");
const api = await import("../src/lib/montra-api.ts");
const constants = await import("../src/lib/constants.ts");

const tests = [];
const test = (name, run) => tests.push({ name, run });
const address = (number) => `0x${BigInt(number).toString(16).padStart(40, "0")}`;
const compositeAddress = address(0x1000);
const assetA = address(0x2001);
const assetB = address(0x2002);
const assetC = address(0x2003);
const creator = address(0xc0ffee);
const wallet = address(0x9999);

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function requestUrl(input) {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

async function withMockFetch(handler, run) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const result = await handler(requestUrl(input), init);
    return result instanceof Response ? result : jsonResponse(result);
  };
  try {
    return await run();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

function rawCard(overrides = {}) {
  return {
    address: compositeAddress,
    name: "Card",
    symbol: "CARD",
    creator,
    createdAt: 1,
    legs: [],
    rewardsInside: [],
    supply: "1000000000000000000",
    holders: 1,
    value: { usd: 1, hype: "0.1", trusted: true, asOfBlock: 100 },
    pool: { depthHype: "1000", premiumBps: 0, price: "1" },
    heldUsd: 10,
    launchUsd: 1,
    barred: false,
    inKindOnly: false,
    byMontra: true,
    house: false,
    ...overrides,
  };
}

function leg(addressValue, symbol, weightBps) {
  return { address: addressValue, symbol, weightBps };
}

test("exact integer and decimal math never uses unsafe Number intermediates", () => {
  const huge = 900719925474099312345n;
  assert.equal(math.toBigIntExact(huge.toString()), huge);
  assert.throws(() => math.toBigIntExact(9007199254740992), /safe integer/);
  assert.equal(math.decimalToBaseUnits("1.234567890123456789", 18), 1234567890123456789n);
  assert.equal(math.decimalToBaseUnits("1e-6", 6), 1n);
  assert.equal(math.decimalToBaseUnits("-0.000001", 6), -1n);
  assert.throws(() => math.decimalToBaseUnits("0.0000001", 6), /precision/);
  assert.equal(math.bigIntToDecimalString(1234567890123456789n, 18), "1.234567890123456789");
  assert.equal(math.bigIntToDecimalString(-1500000n, 6), "-1.5");
  assert.equal(math.formatWei(1234567890123456789n), "1.234567890123456789");
  assert.equal(math.formatWei(1234567n, 6, 2), "1.23");
  assert.equal(math.formatTokenUnits(1500000n, 6, "USDC"), "1.5 USDC");
  assert.equal(math.formatUsd(1234.5), "$1,234.50");
  assert.equal(math.formatUsd(null), "—");
  assert.equal(
    math.rationalToDecimalString(math.rationalFromBaseUnitsAndPrice("2000000000000000000", 18, "3.5")),
    "7",
  );
});

test("directory pagination uses cursor, dedupes case-insensitively, and computes eligibility", async () => {
  const first = rawCard({ address: address(0x1001), symbol: "FIRST", heldUsd: 20 });
  const shallow = rawCard({
    address: address(0x1002),
    symbol: "SHALLOW",
    pool: { depthHype: "999", premiumBps: null },
  });
  const untrusted = rawCard({
    address: address(0x1003),
    symbol: "UNTRUSTED",
    value: { usd: null, trusted: false, asOfBlock: 100 },
    pool: { depthHype: "5000", premiumBps: 1 },
  });
  const requests = [];
  const result = await withMockFetch(async (url) => {
    const parsed = new URL(url);
    requests.push(parsed);
    if (parsed.pathname === "/api/composites/config") {
      return { minPoolDepthHype: "1000", head: 110, scannedTo: 100, factory: address(0xfab) };
    }
    if (parsed.pathname === "/api/composites") {
      assert.equal(parsed.searchParams.get("show"), "all");
      assert.equal(parsed.searchParams.get("limit"), "100");
      if (parsed.searchParams.get("cursor") === "next-page") {
        return { composites: [{ ...first, address: first.address.toUpperCase() }, untrusted], next: null };
      }
      return { composites: [first, shallow], next: "next-page" };
    }
    throw new Error(`unexpected URL ${url}`);
  }, () => api.fetchDirectorySnapshot());

  assert.equal(result.composites.length, 3);
  assert.equal(result.provenance.duplicateAddressCount, 1);
  assert.equal(result.config.indexerLagBlocks, 10);
  assert.equal(result.provenance.indexerLagBlocks, 10);
  assert.deepEqual(result.flagships.map((card) => card.symbol), ["FIRST"]);
  assert.equal(result.eligibility.find((row) => row.symbol === "SHALLOW").eligible, false);
  assert.equal(result.eligibility.find((row) => row.symbol === "UNTRUSTED").eligible, false);
  assert.equal(requests.filter((url) => url.searchParams.get("cursor") === "next-page").length, 1);
  assert.equal(result.provenance.label, "API mixed snapshot");
});

test("flow reconciliation is exact, zero-fills null flow fields, and forward-fills display values", () => {
  const payload = {
    range: "7d",
    bucketSeconds: 3600,
    points: [
      { t: 0, supply: "1000", minted: "0", redeemed: "0", volumeHype: null, pool: null, premiumBps: null, trusted: false, usd: null, hype: null },
      { t: 3600000, supply: "1500", minted: "500", redeemed: null, volumeHype: "7", pool: "1.25", premiumBps: 5, trusted: true, usd: 2, hype: "0.2" },
      { t: 7200000, supply: "1300", minted: null, redeemed: "200", volumeHype: null, pool: null, premiumBps: null, trusted: false, usd: null, hype: null },
    ],
  };
  const result = api.reconcileSeriesPayload(compositeAddress, "7d", payload, "mock:series");
  assert.equal(result.netFlowWei, "300");
  assert.equal(result.supplyDeltaWei, "300");
  assert.equal(result.residualWei, "0");
  assert.equal(result.isConsistent, true);
  assert.equal(result.windowVolumeHypeWei, "7");
  assert.deepEqual(result.nullPoolBuckets, [0, 7200000]);
  assert.deepEqual(result.nullPremiumBuckets, [0, 7200000]);
  assert.deepEqual(result.untrustedBuckets, [0, 7200000]);
  assert.equal(result.points[1].redeemedWei, "0");
  assert.equal(result.points[2].mintedWei, "0");
  assert.equal(result.points[2].poolForwardFilled, "1.25");
  assert.equal(result.points[2].premiumBpsForwardFilled, 5);
  assert.equal(result.points[2].pool, null);

  const inconsistent = structuredClone(payload);
  inconsistent.points[2].supply = "1301";
  const rejected = api.reconcileSeriesPayload(compositeAddress, "7d", inconsistent, "mock:series");
  assert.equal(rejected.residualWei, "-1");
  assert.equal(rejected.isConsistent, false);
});

test("the first series point is an opening baseline, not a second flow interval", () => {
  const result = api.reconcileSeriesPayload(compositeAddress, "7d", {
    bucketSeconds: 3600,
    points: [
      { t: 0, supply: "1000", minted: "999", redeemed: "0", volumeHype: "999", pool: null, premiumBps: null, trusted: true },
      { t: 1, supply: "1500", minted: "500", redeemed: "0", volumeHype: "7", pool: null, premiumBps: null, trusted: true },
      { t: 2, supply: "1300", minted: "0", redeemed: "200", volumeHype: "11", pool: null, premiumBps: null, trusted: true },
    ],
  }, "mock:series");
  assert.equal(result.netFlowWei, "300");
  assert.equal(result.supplyDeltaWei, "300");
  assert.equal(result.residualWei, "0");
  assert.equal(result.windowVolumeHypeWei, "18");
  assert.equal(result.isConsistent, true);
});

test("missing supply is explicitly imputed instead of causing BigInt(null) or silent zero accounting", () => {
  const result = api.reconcileSeriesPayload(compositeAddress, "7d", {
    bucketSeconds: 3600,
    points: [
      { t: 0, supply: null, minted: null, redeemed: null, volumeHype: null, pool: null, premiumBps: null, trusted: null },
      { t: 1, supply: "1000", minted: "0", redeemed: "0", volumeHype: "0", pool: null, premiumBps: null, trusted: true },
      { t: 2, supply: null, minted: "0", redeemed: "0", volumeHype: "0", pool: null, premiumBps: null, trusted: true },
    ],
  }, "mock:series");
  assert.equal(result.supplyForwardFilledCount, 2);
  assert.equal(result.points[0].supplyWei, "1000");
  assert.equal(result.points[2].supplyWei, "1000");
  assert.equal(result.points[0].supplyWasForwardFilled, true);
  assert.equal(result.residualWei, "0");
});

test("flow fetch selects the requested range and preserves exact large wei values", async () => {
  const huge = "900719925474099312345";
  let requested;
  const result = await withMockFetch(async (url) => {
    requested = new URL(url);
    return {
      bucketSeconds: 14400,
      points: [
        { t: 0, supply: "0", minted: "0", redeemed: "0", volumeHype: "0", pool: null, premiumBps: null, trusted: true },
        { t: 14400000, supply: huge, minted: huge, redeemed: "0", volumeHype: huge, pool: null, premiumBps: null, trusted: true },
      ],
    };
  }, () => api.fetchFlowReconciliation(compositeAddress, "30d"));
  assert.equal(requested.searchParams.get("range"), "30d");
  assert.equal(result.windowHours, 720);
  assert.equal(result.bucketSeconds, 14400);
  assert.equal(result.netFlowWei, huge);
  assert.equal(result.supplyDeltaWei, huge);
  assert.equal(result.residualWei, "0");
  assert.equal(result.windowVolumeHypeWei, huge);
});

test("overlap joins addresses rather than symbols and applies the multi-leg threshold", () => {
  const whype = address(0xaaaa);
  const shared = address(0xbbbb);
  const onlyA = address(0xcccc);
  const sameSymbolDifferentAddress = address(0xdddd);
  const cards = [
    { address: address(0xa), name: "A", symbol: "A", legs: [leg(whype, "WHYPE", 5000), leg(shared, "SHARED", 3000), leg(onlyA, "ONLY_A", 2000)] },
    { address: address(0xb), name: "B", symbol: "B", legs: [leg(whype, "WHYPE", 4000), leg(shared, "SHARED", 6000)] },
    { address: address(0xc), name: "C", symbol: "C", legs: [leg(whype, "WHYPE", 10000)] },
    { address: address(0xd), name: "D", symbol: "D", legs: [leg(sameSymbolDifferentAddress, "WHYPE", 10000)] },
  ];
  const pairs = api.computeRecipeOverlap(cards);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].a, address(0xa));
  assert.equal(pairs[0].b, address(0xb));
  assert.deepEqual(pairs[0].sharedAddresses, [whype, shared]);
  assert.equal(pairs[0].sharedCount, 2);
  assert.equal(pairs[0].sharedMinWeightBps, 7000);
  assert.equal(pairs[0].dotBps, 3800);
  const inclusive = api.computeRecipeOverlap(cards, 1);
  assert.ok(inclusive.length > 1);
  assert.ok(inclusive.every((pair) => !pair.sharedAddresses.includes(sameSymbolDifferentAddress)));
});

test("look-through values only priced recipe legs and never adds rewardsInside", async () => {
  const detail = rawCard({
    address: compositeAddress,
    asOfBlock: 12345,
    recipe: [
      { address: assetA, symbol: "A", name: "Asset A", decimals: 18, balance: "2000000000000000000", usd: "3.5", usdAt: 200, weightBps: 5000 },
      { address: assetB, symbol: "B", name: "Asset B", decimals: 6, balance: "2500000", usd: "0.25", usdAt: 100, weightBps: 3000 },
      { address: assetC, symbol: "C", name: "Asset C", decimals: 18, balance: "999999999999999999999", usd: null, usdAt: null, weightBps: 2000 },
    ],
    rewardsInside: [{ address: address(0xeeee), symbol: "REWARD", balance: "999999999999999999999", usd: 1000 }],
  });
  const result = await withMockFetch(async (url) => {
    assert.equal(new URL(url).pathname, `/api/composites/${compositeAddress}`);
    return detail;
  }, () => api.fetchRecipeLookThrough(compositeAddress));
  assert.equal(result.totalLegs, 3);
  assert.equal(result.pricedCount, 2);
  assert.equal(result.valuedCount, 2);
  assert.equal(result.allPriced, false);
  assert.equal(result.lookThroughTotalUsd, 7.625);
  assert.equal(result.lookThroughTotalUsdExact, "7.625");
  assert.equal(result.legs.length, 3);
  assert.equal(result.rewardsInsideCount, 1);
  assert.equal(result.asOfBlock, 12345);
  assert.equal(result.usdAtMin, 100);
  assert.equal(result.usdAtMax, 200);
  assert.equal(result.legs[2].valueUsd, null);
});

test("supply split separates categories, counts strict dust, and dedupes holder rows", async () => {
  const pool = constants.POOL_MANAGER_ADDRESS.toLowerCase();
  const dead = constants.DEAD_ADDRESS.toLowerCase();
  const walletA = address(0x3001);
  const dust = address(0x3002);
  const threshold = address(0x3003);
  const remainder = address(0x3004);
  const rows = [
    { address: pool, balance: "5000000000000000000", label: null },
    { address: dead, balance: "1000000000000000000", label: null },
    { address: creator, balance: "2000000000000000000", label: "creator" },
    { address: walletA, balance: "1000000000000000000", label: null },
    { address: dust, balance: "999999999999999", label: null },
    { address: threshold, balance: "1000000000000000", label: null },
    { address: remainder, balance: "998000000000000001", label: null },
    { address: walletA.toUpperCase(), balance: "1000000000000000000", label: null },
  ];
  const total = rows.slice(0, 7).reduce((sum, row) => sum + BigInt(row.balance), 0n);
  assert.equal(total, 10000000000000000000n);
  const result = await withMockFetch(async (url) => {
    assert.equal(new URL(url).pathname, `/api/composites/${compositeAddress}/holders`);
    return { holders: rows, supply: total.toString(), count: 7 };
  }, () => api.fetchSupplySplit(compositeAddress));
  assert.equal(result.totalSupplyWei, total.toString());
  assert.equal(result.classifiedSupplyWei, total.toString());
  assert.equal(result.unaccountedWei, "0");
  assert.equal(result.duplicateAddressCount, 1);
  assert.equal(result.poolWei, "5000000000000000000");
  assert.equal(result.lockedWei, "1000000000000000000");
  assert.equal(result.creatorWei, "2000000000000000000");
  assert.equal(result.walletFloatWei, "2000000000000000000");
  assert.equal(result.poolPct, 50);
  assert.equal(result.lockedPct, 10);
  assert.equal(result.creatorPct, 20);
  assert.equal(result.walletFloatPct, 20);
  assert.equal(result.dustCount, 1);
  assert.equal(result.dustWei, "999999999999999");
  assert.equal(result.rows.find((row) => row.address === dead).category, "locked");
  assert.equal(result.rows.find((row) => row.address === pool).category, "pool");
  assert.equal(result.rows.find((row) => row.address === threshold).isDust, false);
  assert.equal(result.rows.find((row) => row.address === dust).isDust, true);
});

test("wallet exposure keeps held and created separate and reports missing USD without PnL", async () => {
  const heldCard = rawCard({ address: address(0x5001), symbol: "HELD" });
  const missingCard = rawCard({ address: address(0x5002), symbol: "MISSING" });
  const createdCard = rawCard({ address: address(0x5003), symbol: "CREATED" });
  const result = await withMockFetch(async (url) => {
    assert.equal(new URL(url).pathname, `/api/wallets/${wallet}/composites`);
    return {
      held: [
        { composite: heldCard, balance: "100", usd: "12.5" },
        { composite: missingCard, balance: "200", usd: null },
      ],
      created: [heldCard, createdCard],
    };
  }, () => api.fetchWalletExposure(wallet));
  assert.equal(result.held.length, 2);
  assert.equal(result.created.length, 2);
  assert.equal(result.held[0].address, heldCard.address);
  assert.equal(result.created[0].address, heldCard.address);
  assert.equal(result.currentHeldUsd, 12.5);
  assert.equal(result.currentHeldUsdExact, "12.5");
  assert.equal(result.missingUsdCount, 1);
  assert.equal("pnl" in result, false);
  assert.equal("retention" in result, false);
});

test("registry key is right-padded bytes32 and RPC constants stay on Elysium", async () => {
  const rpc = await import("../src/lib/rpc.ts");
  assert.equal(constants.ELYSIUM_CHAIN_ID, 99901);
  assert.equal(rpc.registryKey("compositeFactory"), "0x636f6d706f73697465466163746f727900000000000000000000000000000000");
  assert.equal(constants.PRIMARY_RPC, "https://rpc.elysium.kinetiq.xyz");
  assert.equal(constants.FALLBACK_RPC, "https://rpc.montramarkets.xyz");
});

test("RPC transport fails over to the fallback and reports the responding URL", async () => {
  const rpc = await import("../src/lib/rpc.ts");
  const calls = [];
  await withMockFetch(async (url) => {
    calls.push(url);
    if (url.includes("rpc.elysium.kinetiq.xyz")) {
      return jsonResponse({ jsonrpc: "2.0", id: 1, error: { code: -32017, message: "Rate Limit Exceeded" } });
    }
    return jsonResponse({ jsonrpc: "2.0", id: 1, result: "0x1863d" });
  }, async () => {
    const { client, getLastRpcUrl } = rpc.createElysiumRpcClient();
    assert.equal(await client.getChainId(), 99901);
    assert.equal(getLastRpcUrl(), constants.FALLBACK_RPC);
  });
  assert.ok(calls.some((url) => url.includes("rpc.elysium.kinetiq.xyz")));
  assert.ok(calls.some((url) => url.includes("rpc.montramarkets.xyz")));
});

test("audit regressions: untrusted look-through separation, duplicate leg dedupe, null weights, late creator, missing supply, duplicate timestamps", async () => {
  // 1. All-null supply cannot pass consistency; duplicate timestamps are deduped; untrusted buckets clear isTrustedConsistent
  const allNull = api.reconcileSeriesPayload(compositeAddress, "30d", {
    bucketSeconds: 14400,
    points: [
      { t: 1000, supply: null, minted: null, redeemed: null, volumeHype: null, pool: null, premiumBps: null, trusted: false },
      { t: 1000, supply: null, minted: null, redeemed: null, volumeHype: null, pool: null, premiumBps: null, trusted: false },
      { t: 2000, supply: null, minted: null, redeemed: null, volumeHype: null, pool: null, premiumBps: null, trusted: false },
    ],
  }, "mock:allnull");
  assert.equal(allNull.duplicateTimestampCount, 1);
  assert.equal(allNull.isConsistent, false);
  assert.equal(allNull.isTrustedConsistent, false);
  assert.equal(allNull.points[0].supplyObservedWei, null);

  // 2. Null weightBps stays null in overlap instead of coercing to 0
  const nullWeightPairs = api.computeRecipeOverlap([
    { address: address(0x6001), name: "X", symbol: "X", legs: [{ address: assetA, symbol: "A", weightBps: null }] },
    { address: address(0x6002), name: "Y", symbol: "Y", legs: [{ address: assetA, symbol: "A", weightBps: 5000 }] },
  ], 1);
  assert.equal(nullWeightPairs.length, 1);
  assert.equal(nullWeightPairs[0].hasMissingWeight, true);
  assert.equal(nullWeightPairs[0].sharedMinWeightBps, null);
  assert.equal(nullWeightPairs[0].dotBps, null);

  // 3. Look-through dedupes duplicate leg addresses and separates trusted=false legs
  const lt = await withMockFetch(async () => rawCard({
    address: compositeAddress,
    recipe: [
      { address: assetA, symbol: "A", decimals: 18, balance: "1000000000000000000", usd: "10", usdAt: 100, trusted: true },
      { address: assetA, symbol: "A", decimals: 18, balance: "1000000000000000000", usd: "10", usdAt: 100, trusted: true },
      { address: assetB, symbol: "B", decimals: 18, balance: "2000000000000000000", usd: "5", usdAt: 100, trusted: false },
    ],
  }), () => api.fetchRecipeLookThrough(compositeAddress));
  assert.equal(lt.totalLegs, 2);
  assert.equal(lt.provenance.duplicateAddressCount, 1);
  assert.equal(lt.trustedTotalUsdExact, "10");
  assert.equal(lt.untrustedTotalUsdExact, "10");
  assert.equal(lt.allPriced, false);

  // 4. Supply split re-classifies creator found on page 2 and refuses fake 100% when supply is omitted
  const lateSplit = await withMockFetch(async (url) => {
    const parsed = new URL(url);
    if (parsed.searchParams.get("cursor") === "p2") {
      return { creator, holders: [{ address: wallet, balance: "5000000000000000000", label: null }], next: null };
    }
    return { holders: [{ address: creator, balance: "5000000000000000000", label: null }], next: "p2" };
  }, () => api.fetchSupplySplit(compositeAddress));
  assert.equal(lateSplit.hasIndependentTotalSupply, false);
  assert.equal(lateSplit.poolPct, null);
  assert.equal(lateSplit.rows.find((r) => r.address === creator).category, "creator");
});

let passed = 0;
const failures = [];
for (const { name, run } of tests) {
  try {
    await run();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.error(`FAIL ${name}`);
    console.error(error?.stack ?? error);
  }
}

console.log(`\n${passed}/${tests.length} tests passed`);
if (failures.length > 0) {
  process.exitCode = 1;
} else {
  console.log("UNIT REGRESSION SUITE: PASS");
}
