import {
  API_BASE_URL,
  BPS_DENOMINATOR,
  DEAD_ADDRESS,
  DEFAULT_MIN_SHARED,
  DIRECTORY_PAGE_SIZE,
  DUST_THRESHOLD_WEI,
  POOL_MANAGER_ADDRESS,
  ZERO_ADDRESS,
} from "./constants";
import {
  bigIntToSafeNumber,
  decimalToRational,
  minBigInt,
  rationalFromBaseUnitsAndPrice,
  rationalToDecimalString,
  rationalToNumber,
  sumRational,
  toBigIntExact,
  type DecimalLike,
  type IntegerLike,
  type Rational,
} from "./math";
import type {
  CompositeCard,
  CompositeLeg,
  CompositePool,
  CompositeReward,
  CompositeValue,
  DirectoryConfig,
  DirectorySnapshot,
  FlagshipEligibility,
  FlowReconciliation,
  LookThroughLeg,
  OverlapPair,
  ProvenanceManifest,
  RecipeLookThrough,
  SeriesBucket,
  SupplyCategory,
  SupplySplit,
  SupplySplitRow,
  WalletExposure,
  WalletHeldPosition,
} from "./types";

type RawRecord = Record<string, unknown>;

const API_ROOT = API_BASE_URL.replace(/\/$/, "");
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_PAGES = 1_000;

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function asRecord(value: unknown, label: string): RawRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object`);
  }
  return value as RawRecord;
}

function asOptionalRecord(value: unknown, label: string): RawRecord | null {
  if (value === null || value === undefined) return null;
  return asRecord(value, label);
}

function asArray(value: unknown, label: string): unknown[] {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) throw new TypeError(`${label} must be an array`);
  return value;
}

function textOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text : null;
}

function booleanOrNull(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function numberOrNull(value: unknown, label = "number"): number | null {
  if (value === null || value === undefined || value === "") return null;
  const result = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(result)) throw new TypeError(`${label} must be finite`);
  return result;
}

function integerStringOrNull(value: unknown, label = "integer"): string | null {
  if (value === null || value === undefined || value === "") return null;
  return toBigIntExact(value as IntegerLike, label).toString();
}

function integerOrNull(value: unknown, label = "integer"): bigint | null {
  if (value === null || value === undefined || value === "") return null;
  return toBigIntExact(value as IntegerLike, label);
}

function addressKey(value: unknown): string {
  const address = textOrNull(value);
  if (!address) throw new TypeError("contract address is required");
  return address.toLowerCase();
}

function decimalTextOrNull(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  throw new TypeError("decimal value must be a string or finite number");
}

function makeManifest(
  sourceUrls: string[],
  counts: Partial<ProvenanceManifest> = {},
): ProvenanceManifest {
  return {
    sourceUrls: [...new Set(sourceUrls)],
    fetchedAt: new Date().toISOString(),
    asOfBlock: counts.asOfBlock ?? null,
    indexerLagBlocks: counts.indexerLagBlocks ?? null,
    nullPoolCount: counts.nullPoolCount ?? 0,
    nullPremiumCount: counts.nullPremiumCount ?? 0,
    untrustedCount: counts.untrustedCount ?? 0,
    duplicateAddressCount: counts.duplicateAddressCount ?? 0,
    label: "API mixed snapshot",
  };
}

/** Fetch JSON with a timeout and a useful endpoint error. */
export async function fetchMontraJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(`HTTP ${response.status}${body ? `: ${body.slice(0, 300)}` : ""}`);
    }
    return await response.json();
  } catch (error) {
    throw new Error(`Montra API request failed for ${url}: ${errorMessage(error)}`);
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeLeg(input: unknown): CompositeLeg | null {
  const raw = asOptionalRecord(input, "composite leg");
  if (!raw) return null;
  const address = textOrNull(raw.address);
  if (!address) return null;
  const rawWeight = raw.weightBps ?? raw.weight;
  const weight = integerOrNull(rawWeight, "weightBps");
  if (weight !== null && weight < 0n) throw new RangeError("weightBps cannot be negative");
  return {
    address: address.toLowerCase(),
    symbol: textOrNull(raw.symbol) ?? "",
    weightBps: weight === null ? null : bigIntToSafeNumber(weight, "weightBps"),
    name: textOrNull(raw.name),
    kind: textOrNull(raw.kind),
    decimals: numberOrNull(raw.decimals, "leg decimals"),
    imageUrl: textOrNull(raw.imageUrl),
  };
}

function normalizePool(input: unknown): CompositePool | null {
  const raw = asOptionalRecord(input, "pool");
  if (!raw) return null;
  return {
    ...raw,
    poolId: textOrNull(raw.poolId),
    price: decimalTextOrNull(raw.price),
    reserveHype: integerStringOrNull(raw.reserveHype, "reserveHype"),
    depthHype: integerStringOrNull(raw.depthHype, "depthHype"),
    volume24hHype: integerStringOrNull(raw.volume24hHype, "volume24hHype"),
    premiumBps: numberOrNull(raw.premiumBps, "premiumBps"),
  } as CompositePool;
}

function normalizeValue(input: unknown): CompositeValue | null {
  const raw = asOptionalRecord(input, "value");
  if (!raw) return null;
  return {
    ...raw,
    usd: (raw.usd ?? null) as number | string | null,
    hype: decimalTextOrNull(raw.hype),
    trusted: booleanOrNull(raw.trusted),
    at: numberOrNull(raw.at, "value.at"),
    asOfBlock: numberOrNull(raw.asOfBlock, "value.asOfBlock"),
  } as CompositeValue;
}

/** Normalize both directory cards and the composite objects nested in wallets. */
export function normalizeCompositeCard(input: unknown): CompositeCard {
  const raw = asRecord(input, "composite");
  const address = addressKey(raw.address);
  const value = normalizeValue(raw.value);
  const pool = normalizePool(raw.pool);
  const supply = integerStringOrNull(raw.supply ?? raw.supplyWei, "supply");
  const legs = asArray(raw.legs, "composite legs")
    .map(normalizeLeg)
    .filter((leg): leg is CompositeLeg => leg !== null);
  const trusted = value?.trusted ?? booleanOrNull(raw.trusted);
  const asOfBlock = numberOrNull(raw.asOfBlock ?? value?.asOfBlock, "asOfBlock");

  return {
    address,
    name: textOrNull(raw.name) ?? "",
    symbol: textOrNull(raw.symbol) ?? "",
    legs,
    creator: textOrNull(raw.creator),
    createdAt: numberOrNull(raw.createdAt, "createdAt"),
    rewardsInside: asArray(raw.rewardsInside, "rewardsInside") as CompositeReward[],
    supplyWei: supply ?? undefined,
    supply: supply ?? undefined,
    holders: numberOrNull(raw.holders, "holders"),
    value,
    valueUsd: numberOrNull(value?.usd ?? raw.valueUsd, "valueUsd"),
    valueHype: decimalTextOrNull(value?.hype ?? raw.valueHype),
    trusted,
    asOfBlock,
    pool,
    heldUsd: numberOrNull(raw.heldUsd, "heldUsd"),
    launchUsd: numberOrNull(raw.launchUsd, "launchUsd"),
    byMontra: raw.byMontra === true,
    house: raw.house === true,
    barred: raw.barred === true,
    inKindOnly: raw.inKindOnly === true,
  };
}

function pageUrl(base: string, cursor: string): string {
  const url = new URL(base);
  url.searchParams.set("cursor", cursor);
  return url.toString();
}

function nextCursor(payload: RawRecord, seen: Set<string>): string | null {
  const value = payload.next;
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") throw new TypeError("pagination next must be a string or null");
  if (seen.has(value)) throw new Error("pagination cursor repeated; refusing an infinite loop");
  seen.add(value);
  return value;
}

function eligibilityFor(
  card: CompositeCard,
  minPoolDepthHype: bigint,
  minPoolDepthText: string,
  indexerLagBlocks: number | null,
): FlagshipEligibility {
  const reasons: string[] = [];
  const depthText = card.pool?.depthHype ?? null;
  let depth: bigint | null = null;
  if (depthText !== null) {
    depth = toBigIntExact(depthText, "pool depth");
    if (depth < minPoolDepthHype) reasons.push("pool depth below config minimum");
  } else {
    reasons.push("pool depth is missing");
  }
  if (!card.pool) reasons.push("pool is missing");
  if (card.barred === true) reasons.push("composite is barred");
  if (card.trusted !== true) reasons.push("value is not trusted");

  return {
    address: card.address.toLowerCase(),
    symbol: card.symbol,
    eligible: reasons.length === 0,
    reasons,
    minPoolDepthHype: minPoolDepthText,
    poolDepthHype: depthText,
    indexerLagBlocks,
    trusted: card.trusted ?? null,
    barred: card.barred === true,
  };
}

/** Fetch every directory page, dedupe by lowercase address, and rate flagships. */
export async function fetchDirectorySnapshot(): Promise<DirectorySnapshot> {
  const configUrl = `${API_ROOT}/api/composites/config`;
  const firstUrl = `${API_ROOT}/api/composites?show=all&limit=${DIRECTORY_PAGE_SIZE}`;
  const configPayload = asRecord(await fetchMontraJson(configUrl), "composites config");
  const minPoolDepthText = integerStringOrNull(
    configPayload.minPoolDepthHype,
    "minPoolDepthHype",
  );
  if (minPoolDepthText === null) throw new TypeError("config minPoolDepthHype is required");
  const minPoolDepth = toBigIntExact(minPoolDepthText);
  const head = numberOrNull(configPayload.head, "config head");
  const scannedTo = numberOrNull(configPayload.scannedTo, "config scannedTo");
  const indexerLagBlocks = head !== null && scannedTo !== null ? head - scannedTo : null;
  const config: DirectoryConfig = {
    minPoolDepthHype: minPoolDepthText,
    head,
    scannedTo,
    indexerLagBlocks,
    factory: textOrNull(configPayload.factory),
  };

  const cards = new Map<string, CompositeCard>();
  const sourceUrls = [configUrl];
  const seenCursors = new Set<string>();
  let duplicateAddressCount = 0;
  let url: string | null = firstUrl;
  let pages = 0;

  while (url !== null) {
    if (++pages > MAX_PAGES) throw new Error("directory pagination exceeded safety limit");
    sourceUrls.push(url);
    const payload = asRecord(await fetchMontraJson(url), "directory page");
    for (const row of asArray(payload.composites, "composites")) {
      const card = normalizeCompositeCard(row);
      const key = card.address.toLowerCase();
      if (cards.has(key)) {
        duplicateAddressCount += 1;
      } else {
        cards.set(key, card);
      }
    }
    const cursor = nextCursor(payload, seenCursors);
    url = cursor === null ? null : pageUrl(firstUrl, cursor);
  }

  const composites = [...cards.values()];
  const eligibility = composites.map((card) =>
    eligibilityFor(card, minPoolDepth, minPoolDepthText, indexerLagBlocks),
  );
  composites.forEach((card, index) => {
    card.flagship = eligibility[index];
  });
  const flagships = composites
    .filter((card) => card.flagship?.eligible === true)
    .sort((a, b) => {
      const heldDifference = (b.heldUsd ?? Number.NEGATIVE_INFINITY) - (a.heldUsd ?? Number.NEGATIVE_INFINITY);
      return heldDifference || a.address.localeCompare(b.address);
    });
  const asOfBlock = scannedTo ?? composites.reduce<number | null>(
    (latest, card) => card.asOfBlock !== null && card.asOfBlock !== undefined && (latest === null || card.asOfBlock > latest)
      ? card.asOfBlock
      : latest,
    null,
  );
  const provenance = makeManifest(sourceUrls, {
    asOfBlock,
    indexerLagBlocks,
    nullPoolCount: composites.filter((card) => card.pool === null).length,
    nullPremiumCount: composites.filter((card) => card.pool?.premiumBps === null || card.pool?.premiumBps === undefined).length,
    untrustedCount: composites.filter((card) => card.trusted === false).length,
    duplicateAddressCount,
  });

  return { composites, flagships, eligibility, config, provenance };
}

interface NormalizedSeriesRow {
  raw: RawRecord;
  t: number;
  supply: bigint | null;
}

function normalizeSeriesRows(payload: RawRecord): { rows: NormalizedSeriesRow[]; duplicateTimestampCount: number } {
  const byTimestamp = new Map<number, NormalizedSeriesRow>();
  let duplicateTimestampCount = 0;
  for (const input of asArray(payload.points, "series points")) {
    const raw = asRecord(input, "series point");
    const t = numberOrNull(raw.t ?? raw.timestamp, "series timestamp");
    if (t === null) throw new TypeError("series point timestamp is required");
    if (byTimestamp.has(t)) duplicateTimestampCount += 1;
    byTimestamp.set(t, {
      raw,
      t,
      supply: integerOrNull(raw.supply ?? raw.supplyWei, "series supply"),
    });
  }
  const rows = [...byTimestamp.values()].sort((a, b) => a.t - b.t);
  return { rows, duplicateTimestampCount };
}

/** Build exact flow accounting from one series response. Null flow fields are tracked explicitly. */
export function reconcileSeriesPayload(
  address: string,
  range: "7d" | "30d",
  input: unknown,
  sourceUrl: string,
): FlowReconciliation {
  const payload = asRecord(input, "series response");
  const { rows, duplicateTimestampCount } = normalizeSeriesRows(payload);
  const firstKnownSupply = rows.find((row) => row.supply !== null)?.supply ?? null;
  let previousSupply: bigint | null = null;
  let lastPool: string | null = null;
  let lastPremium: number | null = null;
  let supplyForwardFilledCount = 0;
  let nullFlowFieldCount = 0;

  const points: SeriesBucket[] = rows.map((row, index) => {
    const supplyObservedWei = row.supply === null ? null : row.supply.toString();
    let supply = row.supply;
    let supplyWasForwardFilled = false;
    if (supply === null) {
      supply = previousSupply ?? firstKnownSupply ?? 0n;
      supplyWasForwardFilled = true;
      supplyForwardFilledCount += 1;
    } else {
      previousSupply = supply;
    }

    const rawMinted = integerOrNull(row.raw.minted ?? row.raw.mintedWei, "minted");
    const rawRedeemed = integerOrNull(row.raw.redeemed ?? row.raw.redeemedWei, "redeemed");
    const rawVolume = integerOrNull(row.raw.volumeHype ?? row.raw.volumeHypeWei, "volumeHype");
    if (index > 0) {
      if (rawMinted === null) nullFlowFieldCount += 1;
      if (rawRedeemed === null) nullFlowFieldCount += 1;
      if (rawVolume === null) nullFlowFieldCount += 1;
    }
    const minted = rawMinted ?? 0n;
    const redeemed = rawRedeemed ?? 0n;
    const volume = rawVolume ?? 0n;
    const pool = decimalTextOrNull(row.raw.pool);
    const premiumBps = numberOrNull(row.raw.premiumBps, "premiumBps");
    if (pool !== null) lastPool = pool;
    if (premiumBps !== null) lastPremium = premiumBps;
    const trusted = booleanOrNull(row.raw.trusted);
    const supplyText = supply.toString();
    const mintedText = minted.toString();
    const redeemedText = redeemed.toString();
    const volumeText = volume.toString();

    return {
      t: row.t,
      supplyWei: supplyText,
      supplyObservedWei,
      mintedWei: mintedText,
      redeemedWei: redeemedText,
      netFlowWei: (minted - redeemed).toString(),
      volumeHypeWei: volumeText,
      supply: supplyText,
      minted: mintedText,
      redeemed: redeemedText,
      volumeHype: volumeText,
      pool,
      premiumBps,
      poolForwardFilled: pool ?? lastPool,
      premiumBpsForwardFilled: premiumBps ?? lastPremium,
      trusted,
      usd: numberOrNull(row.raw.usd, "series usd"),
      hype: decimalTextOrNull(row.raw.hype),
      isNullPool: pool === null,
      isNullPremium: premiumBps === null,
      isUntrusted: trusted !== true,
      supplyWasForwardFilled,
    };
  });

  // The first point is the opening baseline (169 points describe 168 hourly
  // intervals). Its flow belongs to the preceding interval and must not be
  // counted again against supply[last] - supply[first].
  const flowPoints = points.slice(1);
  const netFlow = flowPoints.reduce((total, point) => total + toBigIntExact(point.netFlowWei), 0n);
  const supplyDelta = points.length > 0
    ? toBigIntExact(points[points.length - 1].supplyWei) - toBigIntExact(points[0].supplyWei)
    : 0n;
  const residual = netFlow - supplyDelta;
  const windowVolume = flowPoints.reduce((total, point) => total + toBigIntExact(point.volumeHypeWei), 0n);
  const nullPoolBuckets = points.filter((point) => point.isNullPool).map((point) => point.t);
  const nullPremiumBuckets = points.filter((point) => point.isNullPremium).map((point) => point.t);
  const untrustedBuckets = points.filter((point) => point.isUntrusted).map((point) => point.t);
  const bucketSeconds = numberOrNull(payload.bucketSeconds, "bucketSeconds") ?? (range === "7d" ? 3600 : 14400);
  if (!Number.isInteger(bucketSeconds) || bucketSeconds <= 0) throw new RangeError("bucketSeconds must be positive");
  const asOfBlock = numberOrNull(payload.asOfBlock, "series asOfBlock");
  const isConsistent = points.length > 1 && firstKnownSupply !== null && residual === 0n;
  const isTrustedConsistent = isConsistent && supplyForwardFilledCount === 0 && untrustedBuckets.length === 0;

  return {
    address: address.toLowerCase(),
    range,
    netFlowWei: netFlow.toString(),
    supplyDeltaWei: supplyDelta.toString(),
    residualWei: residual.toString(),
    isConsistent,
    isTrustedConsistent,
    windowHours: range === "7d" ? 168 : 720,
    bucketSeconds,
    windowVolumeHypeWei: windowVolume.toString(),
    nullPoolBuckets,
    nullPremiumBuckets,
    untrustedBuckets,
    points,
    supplyForwardFilledCount,
    nullFlowFieldCount,
    duplicateTimestampCount,
    provenance: makeManifest([sourceUrl], {
      asOfBlock,
      nullPoolCount: nullPoolBuckets.length,
      nullPremiumCount: nullPremiumBuckets.length,
      untrustedCount: untrustedBuckets.length,
      duplicateAddressCount: duplicateTimestampCount,
    }),
  };
}

export async function fetchFlowReconciliation(
  address: string,
  range: "7d" | "30d" = "7d",
): Promise<FlowReconciliation> {
  if (range !== "7d" && range !== "30d") throw new RangeError("range must be 7d or 30d");
  const url = `${API_ROOT}/api/composites/${encodeURIComponent(address)}/series?range=${range}`;
  const payload = await fetchMontraJson(url);
  return reconcileSeriesPayload(address, range, payload, url);
}

/** Join recipe legs by lowercase contract address, never by symbol. */
export function computeRecipeOverlap(
  composites: CompositeCard[],
  minShared: number = DEFAULT_MIN_SHARED,
): OverlapPair[] {
  if (!Number.isInteger(minShared) || minShared < 0) {
    throw new RangeError("minShared must be a non-negative integer");
  }
  const normalized = composites.map((card) => {
    const legs = new Map<string, CompositeLeg>();
    for (const input of card.legs ?? []) {
      const leg = normalizeLeg(input);
      if (!leg) continue;
      const key = leg.address.toLowerCase();
      // Recipe addresses are unique on-chain. Keeping the first makes malformed
      // duplicate API rows deterministic instead of double-counting them.
      if (!legs.has(key)) legs.set(key, leg);
    }
    return { card, legs };
  });
  const pairs: OverlapPair[] = [];

  for (let leftIndex = 0; leftIndex < normalized.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < normalized.length; rightIndex += 1) {
      const left = normalized[leftIndex];
      const right = normalized[rightIndex];
      const shared = [...left.legs.entries()]
        .filter(([address]) => right.legs.has(address))
        .map(([address, leftLeg]) => ({ address, leftLeg, rightLeg: right.legs.get(address)! }))
        .sort((a, b) => a.address.localeCompare(b.address));
      if (shared.length < minShared) continue;

      let sharedMin = 0n;
      let dotNumerator = 0n;
      let hasMissingWeight = false;
      for (const leg of shared) {
        if (leg.leftLeg.weightBps === null || leg.rightLeg.weightBps === null) {
          hasMissingWeight = true;
          continue;
        }
        const leftWeight = toBigIntExact(leg.leftLeg.weightBps);
        const rightWeight = toBigIntExact(leg.rightLeg.weightBps);
        sharedMin += minBigInt(leftWeight, rightWeight);
        dotNumerator += leftWeight * rightWeight;
      }
      const dotBps = dotNumerator / BPS_DENOMINATOR;
      const symbols: string[] = [];
      for (const leg of shared) {
        const symbol = leg.leftLeg.symbol || leg.rightLeg.symbol;
        if (symbol && !symbols.includes(symbol)) symbols.push(symbol);
      }
      pairs.push({
        a: left.card.address.toLowerCase(),
        b: right.card.address.toLowerCase(),
        aSymbol: left.card.symbol,
        bSymbol: right.card.symbol,
        sharedAddresses: shared.map((leg) => leg.address),
        sharedSymbols: symbols,
        sharedCount: shared.length,
        sharedMinWeightBps: hasMissingWeight ? null : bigIntToSafeNumber(sharedMin, "sharedMinWeightBps"),
        dotBps: hasMissingWeight ? null : bigIntToSafeNumber(dotBps, "dotBps"),
        hasMissingWeight,
      });
    }
  }

  return pairs.sort((a, b) =>
    b.sharedCount - a.sharedCount ||
    (b.dotBps ?? -1) - (a.dotBps ?? -1) ||
    (b.sharedMinWeightBps ?? -1) - (a.sharedMinWeightBps ?? -1) ||
    a.a.localeCompare(b.a) ||
    a.b.localeCompare(b.b),
  );
}

function legUsdValue(raw: RawRecord): number | string | null {
  if (raw.usd === null || raw.usd === undefined) return null;
  if (typeof raw.usd === "number" || typeof raw.usd === "string") return raw.usd;
  throw new TypeError("recipe usd must be a number, string, or null");
}

/** Value only unique recipe legs. rewardsInside is deliberately not added; trusted=false legs are separated. */
export async function fetchRecipeLookThrough(address: string): Promise<RecipeLookThrough> {
  const url = `${API_ROOT}/api/composites/${encodeURIComponent(address)}`;
  const payload = asRecord(await fetchMontraJson(url), "composite detail");
  const rawLegs = payload.recipe === undefined
    ? asArray(payload.legs, "recipe legs")
    : asArray(payload.recipe, "recipe");
  const rewardsInsideCount = asArray(payload.rewardsInside, "rewardsInside").length;
  const values: Rational[] = [];
  const trustedValues: Rational[] = [];
  const untrustedValues: Rational[] = [];
  let pricedCount = 0;
  let valuedCount = 0;
  let trustedValuedCount = 0;
  let untrustedPricedCount = 0;
  let duplicateAddressCount = 0;
  const seenAddresses = new Set<string>();
  const usdTimes: number[] = [];
  const legs: LookThroughLeg[] = [];

  for (const input of rawLegs) {
    const raw = asRecord(input, "recipe leg");
    const legAddress = addressKey(raw.address);
    if (seenAddresses.has(legAddress)) {
      duplicateAddressCount += 1;
      continue;
    }
    seenAddresses.add(legAddress);
    const usd = legUsdValue(raw);
    const priced = usd !== null;
    const trusted = booleanOrNull(raw.trusted);
    const decimals = numberOrNull(raw.decimals, "recipe decimals");
    const balance = integerStringOrNull(raw.balance ?? raw.balanceWei, "recipe balance");
    const usdAt = numberOrNull(raw.usdAt, "recipe usdAt");
    let value: Rational | null = null;
    let pricingError: string | null = null;
    if (priced) {
      pricedCount += 1;
      if (trusted === false) untrustedPricedCount += 1;
      if (usdAt !== null) usdTimes.push(usdAt);
      if (balance === null || decimals === null) {
        pricingError = "priced leg is missing balance or decimals";
      } else {
        try {
          value = rationalFromBaseUnitsAndPrice(balance, decimals, usd as DecimalLike);
          values.push(value);
          valuedCount += 1;
          if (trusted === false) {
            untrustedValues.push(value);
          } else {
            trustedValues.push(value);
            trustedValuedCount += 1;
          }
        } catch (error) {
          pricingError = errorMessage(error);
        }
      }
    } else {
      pricingError = "usd is null";
    }
    const valueExact = value === null ? null : rationalToDecimalString(value);
    legs.push({
      address: legAddress,
      symbol: textOrNull(raw.symbol) ?? "",
      name: textOrNull(raw.name),
      decimals,
      balanceWei: balance,
      balance,
      weightBps: numberOrNull(raw.weightBps, "recipe weightBps"),
      usd,
      usdAt,
      trusted,
      priced,
      valueUsd: value === null ? null : rationalToNumber(value),
      valueUsdExact: valueExact,
      pricingError,
    });
  }

  const total = sumRational(values);
  const trustedTotal = sumRational(trustedValues);
  const untrustedTotal = sumRational(untrustedValues);
  const value = payload.value ? asOptionalRecord(payload.value, "detail value") : null;
  const asOfBlock = numberOrNull(payload.asOfBlock ?? value?.asOfBlock, "detail asOfBlock");
  return {
    address: address.toLowerCase(),
    pricedCount,
    valuedCount,
    trustedValuedCount,
    untrustedPricedCount,
    totalLegs: legs.length,
    allPriced: legs.length > 0 && valuedCount === legs.length && untrustedPricedCount === 0,
    lookThroughTotalUsd: rationalToNumber(total),
    lookThroughTotalUsdExact: rationalToDecimalString(total),
    trustedTotalUsd: rationalToNumber(trustedTotal),
    trustedTotalUsdExact: rationalToDecimalString(trustedTotal),
    untrustedTotalUsd: rationalToNumber(untrustedTotal),
    untrustedTotalUsdExact: rationalToDecimalString(untrustedTotal),
    asOfBlock,
    usdAtMin: usdTimes.length > 0 ? Math.min(...usdTimes) : null,
    usdAtMax: usdTimes.length > 0 ? Math.max(...usdTimes) : null,
    legs,
    rewardsInsideCount,
    provenance: makeManifest([url], {
      asOfBlock,
      untrustedCount: legs.filter((leg) => !leg.priced || leg.pricingError !== null || leg.trusted === false).length,
      duplicateAddressCount,
    }),
  };
}

function holderCategory(
  address: string,
  label: string | null,
  creatorAddresses: Set<string>,
): SupplyCategory {
  const normalizedLabel = label?.toLowerCase() ?? null;
  if (
    address === DEAD_ADDRESS.toLowerCase() ||
    address === ZERO_ADDRESS.toLowerCase() ||
    normalizedLabel === "locked"
  ) return "locked";
  if (
    normalizedLabel === "pool" ||
    normalizedLabel === "pools" ||
    address === POOL_MANAGER_ADDRESS.toLowerCase()
  ) return "pool";
  if (normalizedLabel === "creator" || creatorAddresses.has(address)) return "creator";
  return "wallet";
}

function percentage(balance: bigint, total: bigint): number | null {
  if (total === 0n) return null;
  const ratio = { numerator: balance * 100n, denominator: total };
  // Six decimal places are a display boundary; all underlying amounts stay BigInt.
  return Number(rationalToDecimalString(ratio, 6));
}

/** Split holder rows into mutually exclusive categories and flag strict dust. */
export async function fetchSupplySplit(address: string): Promise<SupplySplit> {
  const firstUrl = `${API_ROOT}/api/composites/${encodeURIComponent(address)}/holders?limit=${DIRECTORY_PAGE_SIZE}`;
  const sourceUrls: string[] = [];
  const seenCursors = new Set<string>();
  const rowsByAddress = new Map<string, SupplySplitRow>();
  const creatorAddresses = new Set<string>();
  let duplicateAddressCount = 0;
  let totalSupply: bigint | null = null;
  let url: string | null = firstUrl;
  let pages = 0;

  while (url !== null) {
    if (++pages > MAX_PAGES) throw new Error("holder pagination exceeded safety limit");
    sourceUrls.push(url);
    const payload = asRecord(await fetchMontraJson(url), "holders response");
    const responseSupply = integerOrNull(payload.supply ?? payload.totalSupply, "holder supply");
    if (responseSupply !== null) totalSupply = responseSupply;
    const creator = textOrNull(payload.creator);
    if (creator) creatorAddresses.add(creator.toLowerCase());
    const nestedComposite = asOptionalRecord(payload.composite, "holder composite");
    const nestedCreator = textOrNull(nestedComposite?.creator);
    if (nestedCreator) creatorAddresses.add(nestedCreator.toLowerCase());

    for (const input of asArray(payload.holders, "holders")) {
      const raw = asRecord(input, "holder");
      const holderAddress = addressKey(raw.address);
      if (rowsByAddress.has(holderAddress)) {
        duplicateAddressCount += 1;
        continue;
      }
      const balance = integerOrNull(raw.balance ?? raw.balanceWei, "holder balance") ?? 0n;
      const label = textOrNull(raw.label);
      const category = holderCategory(holderAddress, label, creatorAddresses);
      const isDust = balance < DUST_THRESHOLD_WEI;
      rowsByAddress.set(holderAddress, {
        address: holderAddress,
        balanceWei: balance.toString(),
        balance: balance.toString(),
        label,
        category,
        isDust,
        dust: isDust,
        pct: null,
        apiPct: numberOrNull(raw.pct, "holder pct"),
      });
    }
    const cursor = nextCursor(payload, seenCursors);
    url = cursor === null ? null : pageUrl(firstUrl, cursor);
  }

  // Re-evaluate categories after all pages are read so late creator metadata applies to earlier rows.
  const rows = [...rowsByAddress.values()];
  const classifiedSupply = rows.reduce((total, row) => total + toBigIntExact(row.balanceWei), 0n);
  const hasIndependentTotalSupply = totalSupply !== null;
  const supply = totalSupply ?? 0n;
  const totals: Record<SupplyCategory, bigint> = { pool: 0n, locked: 0n, creator: 0n, wallet: 0n };
  let dustWei = 0n;
  let dustCount = 0;
  for (const row of rows) {
    row.category = holderCategory(row.address, row.label, creatorAddresses);
    const balance = toBigIntExact(row.balanceWei);
    totals[row.category] += balance;
    row.pct = hasIndependentTotalSupply ? percentage(balance, supply) : null;
    if (row.isDust) {
      dustCount += 1;
      dustWei += balance;
    }
  }
  const unaccounted = hasIndependentTotalSupply ? supply - classifiedSupply : 0n;
  return {
    address: address.toLowerCase(),
    poolPct: hasIndependentTotalSupply ? percentage(totals.pool, supply) : null,
    lockedPct: hasIndependentTotalSupply ? percentage(totals.locked, supply) : null,
    creatorPct: hasIndependentTotalSupply ? percentage(totals.creator, supply) : null,
    walletFloatPct: hasIndependentTotalSupply ? percentage(totals.wallet, supply) : null,
    poolWei: totals.pool.toString(),
    lockedWei: totals.locked.toString(),
    creatorWei: totals.creator.toString(),
    walletFloatWei: totals.wallet.toString(),
    dustCount,
    dustWei: dustWei.toString(),
    totalSupplyWei: supply.toString(),
    hasIndependentTotalSupply,
    classifiedSupplyWei: classifiedSupply.toString(),
    unaccountedWei: unaccounted.toString(),
    rows,
    duplicateAddressCount,
    provenance: makeManifest(sourceUrls, { duplicateAddressCount }),
  };
}

function usdRationalOrNull(value: unknown): Rational | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" && typeof value !== "number") return null;
  try {
    return decimalToRational(value);
  } catch {
    return null;
  }
}

/** Read held and created independently. No PnL or retention is inferred. */
export async function fetchWalletExposure(wallet: string): Promise<WalletExposure> {
  const url = `${API_ROOT}/api/wallets/${encodeURIComponent(wallet)}/composites`;
  const payload = asRecord(await fetchMontraJson(url), "wallet exposure");
  const heldValues: Rational[] = [];
  let missingUsdCount = 0;

  const held: WalletHeldPosition[] = asArray(payload.held, "wallet held").map((input) => {
    const raw = asRecord(input, "held position");
    const composite = normalizeCompositeCard(raw.composite ?? raw);
    const balance = integerStringOrNull(raw.balance ?? raw.balanceWei, "held balance") ?? "0";
    const usd = raw.usd === null || raw.usd === undefined
      ? null
      : (typeof raw.usd === "string" || typeof raw.usd === "number" ? raw.usd : null);
    const value = usdRationalOrNull(usd);
    if (value === null) missingUsdCount += 1;
    else heldValues.push(value);
    return {
      composite,
      address: composite.address,
      symbol: composite.symbol,
      name: composite.name,
      balanceWei: balance,
      balance,
      usd,
      currentUsd: value === null ? null : rationalToNumber(value),
      currentUsdExact: value === null ? null : rationalToDecimalString(value),
    };
  });
  const created = asArray(payload.created, "wallet created").map((input) => {
    const raw = asRecord(input, "created position");
    return normalizeCompositeCard(raw.composite ?? raw);
  });
  const total = sumRational(heldValues);
  return {
    wallet: wallet.toLowerCase(),
    held,
    created,
    currentHeldUsd: rationalToNumber(total),
    currentHeldUsdExact: rationalToDecimalString(total),
    missingUsdCount,
    provenance: makeManifest([url], { untrustedCount: missingUsdCount }),
  };
}

// Kept exported for consumers that need to display a raw decimal without
// accidentally routing wei through Number.
export { decimalToRational, rationalToDecimalString, rationalToNumber, toBigIntExact };
export type { DecimalLike, IntegerLike, Rational };
