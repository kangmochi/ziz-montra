import {
  createPublicClient,
  fallback,
  getAddress,
  http,
  isAddress,
  stringToHex,
  zeroAddress,
  type Address,
} from "viem";
import {
  COMPOSITE_ABI,
  COMPOSITE_FACTORY_ADDRESS,
  COMPOSITE_FACTORY_REGISTRY_KEY,
  ELYSIUM,
  ELYSIUM_CHAIN_ID,
  FACTORY_ABI,
  FALLBACK_RPC,
  ONE_SHARE_WEI,
  PINNED_REGISTRY,
  PRIMARY_RPC,
  REGISTRY_ABI,
} from "./constants";
import { bigIntToSafeNumber } from "./math";
import type { RpcVerification } from "./types";

function messageOf(error: unknown): string {
  if (error && typeof error === "object") {
    const candidate = error as { shortMessage?: unknown; message?: unknown; details?: unknown };
    if (typeof candidate.shortMessage === "string") return candidate.shortMessage;
    if (typeof candidate.message === "string") return candidate.message;
    if (typeof candidate.details === "string") return candidate.details;
  }
  return String(error);
}

export function registryKey(key: string): `0x${string}` {
  // Montra registry keys are right-padded bytes32 strings, not keccak hashes.
  return stringToHex(key, { size: 32 });
}

/**
 * Create an isolated read-only client. The response hook records the last
 * responding endpoint so a report does not claim the primary was used when the
 * fallback served the request.
 */
export function createElysiumRpcClient() {
  let lastRpcUrl = PRIMARY_RPC;
  const trackedHttp = (url: string) => http(url, {
    timeout: 20_000,
    retryCount: 1,
    onFetchResponse: (response) => {
      if (response.ok) lastRpcUrl = (response.url || url).replace(/\/$/, "");
    },
  });
  const client = createPublicClient({
    chain: ELYSIUM,
    transport: fallback(
      [trackedHttp(PRIMARY_RPC), trackedHttp(FALLBACK_RPC)],
      { rank: false, retryCount: 1 },
    ),
  });
  return { client, getLastRpcUrl: () => lastRpcUrl };
}

const defaultClient = createElysiumRpcClient();
/** Shared client for Hermes. It never exposes wallet or write methods. */
export const publicClient = defaultClient.client;
export const rpcClient = publicClient;
export const elysiumRpcClient = publicClient;

async function capture<T>(
  label: string,
  promise: Promise<T>,
  errors: string[],
): Promise<T | null> {
  try {
    return await promise;
  } catch (error) {
    errors.push(`${label}: ${messageOf(error)}`);
    return null;
  }
}

function emptyVerification(rpcUrl = PRIMARY_RPC): RpcVerification {
  return {
    ok: false,
    rpcUrl,
    chainId: null,
    blockNumber: null,
    registryMatch: false,
    isComposite: false,
    claimMask: null,
    assets: [],
    previewRedeemOneShare: [],
    errors: [],
    registryFactory: null,
    factoryAddress: null,
  };
}

function sameAddress(a: string | null, b: string | null): boolean {
  return a !== null && b !== null && a.toLowerCase() === b.toLowerCase();
}

/**
 * Verify one composite using only eth_chainId, eth_blockNumber and eth_call.
 * expectedFactory is optional; live verification supplies the API config value
 * so registryMatch also detects an API/registry mismatch.
 */
export async function verifyCompositeOnChain(
  address: string,
  expectedFactory?: string,
): Promise<RpcVerification> {
  const result = emptyVerification();
  if (!isAddress(address)) {
    result.errors.push(`invalid composite address: ${address}`);
    return result;
  }
  const composite = getAddress(address) as Address;
  let expected: Address | null = null;
  if (expectedFactory !== undefined) {
    if (!isAddress(expectedFactory)) {
      result.errors.push(`invalid expected factory address: ${expectedFactory}`);
    } else {
      expected = getAddress(expectedFactory) as Address;
    }
  }

  const { client, getLastRpcUrl } = createElysiumRpcClient();
  const errors = result.errors;
  const chainId = await capture("eth_chainId", client.getChainId(), errors);
  result.chainId = chainId;
  if (chainId !== null && chainId !== ELYSIUM_CHAIN_ID) {
    errors.push(`unexpected chain ID ${chainId}; expected ${ELYSIUM_CHAIN_ID}`);
  }

  const block = await capture("eth_blockNumber", client.getBlockNumber(), errors);
  if (block !== null) {
    try {
      result.blockNumber = bigIntToSafeNumber(block, "blockNumber");
    } catch (error) {
      errors.push(messageOf(error));
    }
  }
  const blockOptions = block === null ? {} : { blockNumber: block };

  const registeredFactory = await capture(
    "registry compositeFactory",
    client.readContract({
      address: PINNED_REGISTRY,
      abi: REGISTRY_ABI,
      functionName: "get",
      args: [registryKey(COMPOSITE_FACTORY_REGISTRY_KEY)],
      ...blockOptions,
    }),
    errors,
  );
  const referenceFactory = expected ?? COMPOSITE_FACTORY_ADDRESS;
  result.registryFactory = registeredFactory;
  const registeredNonzero = registeredFactory !== null && registeredFactory.toLowerCase() !== zeroAddress;
  result.registryMatch = registeredNonzero && sameAddress(registeredFactory, referenceFactory);
  if (registeredFactory !== null && !registeredNonzero) {
    errors.push("registry compositeFactory returned the zero address");
  }
  if (registeredFactory !== null && !sameAddress(registeredFactory, referenceFactory)) {
    errors.push(`registry compositeFactory mismatch: ${registeredFactory} != ${referenceFactory}`);
  }

  // If the registry read failed, an explicitly supplied expected factory can
  // still be used for diagnostics, but registryMatch remains false.
  const factory = registeredNonzero
    ? registeredFactory
    : expected;
  result.factoryAddress = factory;
  let recognized: boolean | null = null;
  if (factory !== null && factory.toLowerCase() !== zeroAddress) {
    recognized = await capture(
      "factory isComposite",
      client.readContract({
        address: factory,
        abi: FACTORY_ABI,
        functionName: "isComposite",
        args: [composite],
        ...blockOptions,
      }),
      errors,
    );
  } else {
    errors.push("factory isComposite: no nonzero factory available");
  }
  result.isComposite = recognized === true;
  if (recognized === false) errors.push("factory does not recognize this composite");

  const assets = await capture(
    "composite assets",
    client.readContract({
      address: composite,
      abi: COMPOSITE_ABI,
      functionName: "assets",
      ...blockOptions,
    }),
    errors,
  );
  result.assets = assets?.map((asset) => asset.toLowerCase()) ?? [];

  const claimMask = await capture(
    "composite claimMask",
    client.readContract({
      address: composite,
      abi: COMPOSITE_ABI,
      functionName: "claimMask",
      ...blockOptions,
    }),
    errors,
  );
  result.claimMask = claimMask === null ? null : claimMask.toString();

  const preview = await capture(
    "composite previewRedeem(1e18)",
    client.readContract({
      address: composite,
      abi: COMPOSITE_ABI,
      functionName: "previewRedeem",
      args: [ONE_SHARE_WEI],
      ...blockOptions,
    }),
    errors,
  );
  result.previewRedeemOneShare = preview?.map((amount) => amount.toString()) ?? [];
  if (assets !== null && assets.length === 0) {
    errors.push("composite assets() returned an empty array");
  }
  if (assets !== null && preview !== null && assets.length !== preview.length) {
    errors.push(`previewRedeem returned ${preview.length} amounts for ${assets.length} assets`);
  }

  result.rpcUrl = getLastRpcUrl();
  result.ok =
    result.chainId === ELYSIUM_CHAIN_ID &&
    result.blockNumber !== null &&
    result.registryMatch &&
    result.isComposite &&
    assets !== null &&
    assets.length > 0 &&
    claimMask !== null &&
    preview !== null &&
    result.assets.length === result.previewRedeemOneShare.length &&
    errors.length === 0;
  return result;
}
