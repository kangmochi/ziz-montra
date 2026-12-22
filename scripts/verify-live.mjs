import assert from "node:assert/strict";
import { register } from "tsx/esm/api";

register();

const api = await import("../src/lib/montra-api.ts");
const rpc = await import("../src/lib/rpc.ts");
const constants = await import("../src/lib/constants.ts");

const results = [];
async function check(name, run) {
  try {
    const detail = await run();
    results.push({ name, ok: true });
    console.log(`PASS ${name}${detail ? ` — ${detail}` : ""}`);
  } catch (error) {
    results.push({ name, ok: false, error: error?.message ?? String(error) });
    console.error(`FAIL ${name}: ${error?.stack ?? error}`);
  }
}

function finiteNumber(value, label) {
  assert.equal(typeof value, "number", `${label} must be a number`);
  assert.ok(Number.isFinite(value), `${label} must be finite`);
}

let directory = null;
await check("live directory, config, dedupe, and dynamic flagship eligibility", async () => {
  directory = await api.fetchDirectorySnapshot();
  assert.ok(directory.composites.length > 0, "directory is empty");
  assert.equal(directory.provenance.label, "API mixed snapshot");
  assert.ok(directory.config.minPoolDepthHype.length > 0);
  assert.ok(Number.isFinite(directory.config.indexerLagBlocks), "indexer lag is unavailable");
  assert.ok(directory.flagships.length >= constants.FLAGSHIP_VERIFICATION_COUNT,
    `expected at least ${constants.FLAGSHIP_VERIFICATION_COUNT} eligible flagships, got ${directory.flagships.length}`);
  const addresses = directory.composites.map((card) => card.address);
  assert.equal(new Set(addresses).size, addresses.length, "directory contains duplicate lowercase addresses");
  return `${directory.composites.length} cards; flagships=${directory.flagships.slice(0, 4).map((card) => card.symbol).join(",")}; lag=${directory.config.indexerLagBlocks}`;
});

if (directory === null) {
  console.error("\nLIVE VERIFICATION: FAIL — directory could not be loaded");
  process.exitCode = 1;
} else {
  const flagships = directory.flagships.slice(0, constants.FLAGSHIP_VERIFICATION_COUNT);

  await check("recipe overlap is address-joined and respects default minShared=2", async () => {
    const pairs = api.computeRecipeOverlap(directory.composites);
    assert.ok(Array.isArray(pairs));
    for (const pair of pairs) {
      assert.ok(pair.sharedCount >= 2);
      assert.equal(pair.a, pair.a.toLowerCase());
      assert.equal(pair.b, pair.b.toLowerCase());
      assert.equal(pair.sharedCount, pair.sharedAddresses.length);
    }
    return `${pairs.length} pairs`;
  });

  for (const card of flagships) {
    for (const range of ["7d", "30d"]) {
      await check(`${card.symbol} live ${range} flow reconciliation`, async () => {
        const flow = await api.fetchFlowReconciliation(card.address, range);
        assert.ok(flow.points.length > 0, "series has no points");
        assert.equal(flow.range, range);
        assert.equal(flow.residualWei, "0", `residual=${flow.residualWei}`);
        assert.equal(flow.isConsistent, true);
        assert.ok(flow.nullPoolBuckets.length <= flow.points.length);
        assert.ok(flow.untrustedBuckets.length <= flow.points.length);
        return `points=${flow.points.length}; residual=${flow.residualWei}; trustedConsistent=${flow.isTrustedConsistent}; untrusted=${flow.untrustedBuckets.length}; nullPool=${flow.nullPoolBuckets.length}`;
      });
    }

    let lookThroughLegs = [];
    await check(`${card.symbol} live recipe look-through`, async () => {
      const lookThrough = await api.fetchRecipeLookThrough(card.address);
      lookThroughLegs = lookThrough.legs.map((leg) => leg.address).sort();
      assert.equal(lookThrough.totalLegs, lookThrough.legs.length);
      assert.ok(lookThrough.totalLegs > 0, "recipe has no legs");
      assert.ok(lookThrough.pricedCount <= lookThrough.totalLegs);
      assert.ok(lookThrough.valuedCount <= lookThrough.pricedCount);
      finiteNumber(lookThrough.lookThroughTotalUsd, "lookThroughTotalUsd");
      finiteNumber(lookThrough.trustedTotalUsd, "trustedTotalUsd");
      assert.equal(typeof lookThrough.lookThroughTotalUsdExact, "string");
      assert.ok(lookThrough.rewardsInsideCount >= 0);
      return `legs=${lookThrough.totalLegs}; trustedValued=${lookThrough.trustedValuedCount}/${lookThrough.totalLegs}; untrusted=${lookThrough.untrustedPricedCount}; totalUsd=${lookThrough.lookThroughTotalUsdExact}`;
    });

    await check(`${card.symbol} live supply split`, async () => {
      const split = await api.fetchSupplySplit(card.address);
      assert.ok(split.rows.length > 0, "holders response has no rows");
      assert.equal(split.hasIndependentTotalSupply, true, "expected independent totalSupply");
      const categorized = BigInt(split.poolWei) + BigInt(split.lockedWei) + BigInt(split.creatorWei) + BigInt(split.walletFloatWei);
      assert.equal(categorized.toString(), split.classifiedSupplyWei);
      assert.equal((BigInt(split.totalSupplyWei) - categorized).toString(), split.unaccountedWei);
      assert.ok(split.dustCount >= 0);
      return `rows=${split.rows.length}; unaccounted=${split.unaccountedWei}; dust=${split.dustCount}`;
    });

    await check(`${card.symbol} direct Elysium 99901 RPC verification & API asset match`, async () => {
      const verification = await rpc.verifyCompositeOnChain(
        card.address,
        directory.config.factory ?? undefined,
      );
      assert.equal(verification.ok, true, verification.errors.join("; "));
      assert.equal(verification.chainId, 99901);
      assert.equal(verification.registryMatch, true);
      assert.equal(verification.isComposite, true);
      assert.ok(verification.blockNumber !== null);
      assert.ok(verification.assets.length > 0, "assets is empty");
      assert.equal(verification.previewRedeemOneShare.length, verification.assets.length);
      if (lookThroughLegs.length > 0) {
        const rpcAssets = [...verification.assets].sort();
        assert.deepEqual(rpcAssets, lookThroughLegs, "RPC assets() diverged from API recipe addresses");
      }
      assert.deepEqual(verification.errors, []);
      assert.ok([constants.PRIMARY_RPC, constants.FALLBACK_RPC].includes(verification.rpcUrl));
      return `block=${verification.blockNumber}; rpc=${verification.rpcUrl}; assets=${verification.assets.length} (API match); claimMask=${verification.claimMask}`;
    });
  }

  await check("live wallet exposure keeps held/created and missing USD explicit", async () => {
    const creator = flagships[0]?.creator;
    assert.ok(creator, "flagship creator is unavailable for wallet check");
    const exposure = await api.fetchWalletExposure(creator);
    assert.ok(Array.isArray(exposure.held));
    assert.ok(Array.isArray(exposure.created));
    assert.ok(exposure.missingUsdCount >= 0);
    assert.ok(exposure.missingUsdCount <= exposure.held.length);
    finiteNumber(exposure.currentHeldUsd, "currentHeldUsd");
    assert.equal("pnl" in exposure, false);
    assert.equal("retention" in exposure, false);
    return `held=${exposure.held.length}; created=${exposure.created.length}; missingUsd=${exposure.missingUsdCount}`;
  });

  const passed = results.filter((result) => result.ok).length;
  const failed = results.length - passed;
  console.log(`\n${passed}/${results.length} live checks passed`);
  if (failed > 0) {
    console.error(`LIVE VERIFICATION: FAIL (${failed} failed)`);
    process.exitCode = 1;
  } else {
    console.log("LIVE VERIFICATION: PASS — public API and read-only Elysium RPC");
  }
}
