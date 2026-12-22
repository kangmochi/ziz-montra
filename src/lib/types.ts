/** Shared contracts for the data engine and the future Hermes UI. */

export type WeiString = string;
export type UsdString = string;

export interface ProvenanceManifest {
  sourceUrls: string[];
  fetchedAt: string;
  asOfBlock: number | null;
  indexerLagBlocks: number | null;
  nullPoolCount: number;
  nullPremiumCount: number;
  untrustedCount: number;
  duplicateAddressCount: number;
  label: "API mixed snapshot";
}

export interface CompositeLeg {
  address: string;
  symbol: string;
  weightBps: number | null;
  name?: string | null;
  kind?: string | null;
  decimals?: number | null;
  imageUrl?: string | null;
}

export interface CompositeReward {
  address?: string;
  symbol?: string;
  balance?: string | null;
  usd?: number | string | null;
  [key: string]: unknown;
}

export interface CompositePool {
  poolId?: string | null;
  price?: string | null;
  reserveHype?: string | null;
  depthHype?: string | null;
  volume24hHype?: string | null;
  premiumBps?: number | null;
  [key: string]: unknown;
}

export interface CompositeValue {
  usd?: number | string | null;
  hype?: string | null;
  trusted?: boolean | null;
  at?: number | null;
  asOfBlock?: number | null;
  unpriced?: unknown[];
  stale?: unknown[];
  [key: string]: unknown;
}

export interface FlagshipEligibility {
  address: string;
  symbol: string;
  eligible: boolean;
  reasons: string[];
  minPoolDepthHype: WeiString;
  poolDepthHype: WeiString | null;
  indexerLagBlocks: number | null;
  trusted: boolean | null;
  barred: boolean;
}

export interface CompositeCard {
  address: string;
  name: string;
  symbol: string;
  legs: CompositeLeg[];
  creator?: string | null;
  createdAt?: number | null;
  rewardsInside?: CompositeReward[];
  supplyWei?: WeiString;
  /** Raw-API-compatible alias of supplyWei. */
  supply?: WeiString;
  holders?: number | null;
  value?: CompositeValue | null;
  valueUsd?: number | null;
  valueHype?: string | null;
  trusted?: boolean | null;
  asOfBlock?: number | null;
  pool?: CompositePool | null;
  heldUsd?: number | null;
  launchUsd?: number | null;
  byMontra?: boolean;
  house?: boolean;
  barred?: boolean;
  inKindOnly?: boolean;
  flagship?: FlagshipEligibility;
}

export interface DirectoryConfig {
  minPoolDepthHype: WeiString;
  head: number | null;
  scannedTo: number | null;
  indexerLagBlocks: number | null;
  factory: string | null;
}

export interface DirectorySnapshot {
  composites: CompositeCard[];
  /** Eligible cards, ordered by heldUsd descending then address. */
  flagships: CompositeCard[];
  /** One eligibility row per deduped composite, in composites order. */
  eligibility: FlagshipEligibility[];
  config: DirectoryConfig;
  provenance: ProvenanceManifest;
}

export interface SeriesBucket {
  t: number;
  supplyWei: WeiString;
  /** Raw observed supply from API without forward-fill; null if missing. */
  supplyObservedWei: WeiString | null;
  mintedWei: WeiString;
  redeemedWei: WeiString;
  netFlowWei: WeiString;
  volumeHypeWei: WeiString;
  /** Raw-API-compatible aliases; these contain the same exact integers. */
  supply: WeiString;
  minted: WeiString;
  redeemed: WeiString;
  volumeHype: WeiString;
  /** Observed values remain null when the API has no observation. */
  pool: string | null;
  premiumBps: number | null;
  /** Last observation carried forward for display; never used as flow input. */
  poolForwardFilled: string | null;
  premiumBpsForwardFilled: number | null;
  trusted: boolean | null;
  usd: number | null;
  hype: string | null;
  isNullPool: boolean;
  isNullPremium: boolean;
  isUntrusted: boolean;
  supplyWasForwardFilled: boolean;
}

export interface FlowReconciliation {
  address: string;
  range: "7d" | "30d";
  netFlowWei: WeiString;
  supplyDeltaWei: WeiString;
  residualWei: WeiString;
  /** Arithmetic consistency only; it is not a proof of market correctness. */
  isConsistent: boolean;
  /** True only when arithmetically consistent with zero untrusted/imputed buckets. */
  isTrustedConsistent: boolean;
  windowHours: number;
  bucketSeconds: number;
  windowVolumeHypeWei: WeiString;
  /** Timestamps of buckets with missing/untrusted observations. */
  nullPoolBuckets: number[];
  nullPremiumBuckets: number[];
  untrustedBuckets: number[];
  points: SeriesBucket[];
  supplyForwardFilledCount: number;
  nullFlowFieldCount: number;
  duplicateTimestampCount: number;
  provenance: ProvenanceManifest;
}

export interface OverlapPair {
  /** Lowercase composite contract addresses, not symbols. */
  a: string;
  b: string;
  aSymbol: string;
  bSymbol: string;
  sharedAddresses: string[];
  sharedSymbols: string[];
  sharedCount: number;
  /** Null when any shared leg has unavailable weightBps. */
  sharedMinWeightBps: number | null;
  /** floor(sum(weightA * weightB) / 10000), expressed in bps; null if weight missing. */
  dotBps: number | null;
  hasMissingWeight: boolean;
}

export interface LookThroughLeg {
  address: string;
  symbol: string;
  name: string | null;
  decimals: number | null;
  balanceWei: WeiString | null;
  balance: WeiString | null;
  weightBps: number | null;
  usd: number | string | null;
  usdAt: number | null;
  trusted: boolean | null;
  priced: boolean;
  valueUsd: number | null;
  valueUsdExact: UsdString | null;
  pricingError: string | null;
}

export interface RecipeLookThrough {
  address: string;
  pricedCount: number;
  valuedCount: number;
  trustedValuedCount: number;
  untrustedPricedCount: number;
  totalLegs: number;
  allPriced: boolean;
  /** Sum of available valued leg amounts (exact arithmetic over display-only API prices). */
  lookThroughTotalUsd: number;
  lookThroughTotalUsdExact: UsdString;
  trustedTotalUsd: number;
  trustedTotalUsdExact: UsdString;
  untrustedTotalUsd: number;
  untrustedTotalUsdExact: UsdString;
  asOfBlock: number | null;
  usdAtMin: number | null;
  usdAtMax: number | null;
  legs: LookThroughLeg[];
  rewardsInsideCount: number;
  provenance: ProvenanceManifest;
}

export type SupplyCategory = "pool" | "locked" | "creator" | "wallet";

export interface SupplySplitRow {
  address: string;
  balanceWei: WeiString;
  balance: WeiString;
  label: string | null;
  category: SupplyCategory;
  isDust: boolean;
  dust: boolean;
  pct: number | null;
  apiPct: number | null;
}

export interface SupplySplit {
  address: string;
  poolPct: number | null;
  lockedPct: number | null;
  creatorPct: number | null;
  walletFloatPct: number | null;
  poolWei: WeiString;
  lockedWei: WeiString;
  creatorWei: WeiString;
  walletFloatWei: WeiString;
  dustCount: number;
  dustWei: WeiString;
  totalSupplyWei: WeiString;
  hasIndependentTotalSupply: boolean;
  classifiedSupplyWei: WeiString;
  unaccountedWei: WeiString;
  rows: SupplySplitRow[];
  duplicateAddressCount: number;
  provenance: ProvenanceManifest;
}

export interface WalletHeldPosition {
  composite: CompositeCard;
  address: string;
  symbol: string;
  name: string;
  balanceWei: WeiString;
  balance: WeiString;
  /** Current USD value supplied by the wallet endpoint, if available. */
  usd: number | string | null;
  currentUsd: number | null;
  currentUsdExact: UsdString | null;
}

export interface WalletExposure {
  wallet: string;
  held: WalletHeldPosition[];
  created: CompositeCard[];
  /** Sum of known current held values only; see missingUsdCount. */
  currentHeldUsd: number;
  currentHeldUsdExact: UsdString;
  missingUsdCount: number;
  provenance: ProvenanceManifest;
}

export interface RpcVerification {
  ok: boolean;
  rpcUrl: string;
  chainId: number | null;
  blockNumber: number | null;
  registryMatch: boolean;
  isComposite: boolean;
  claimMask: WeiString | null;
  assets: string[];
  /** Exact uint256 amounts returned by previewRedeem(1e18), as strings. */
  previewRedeemOneShare: WeiString[];
  errors: string[];
  registryFactory: string | null;
  factoryAddress: string | null;
}
