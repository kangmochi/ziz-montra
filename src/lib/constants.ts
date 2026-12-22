import { defineChain, getAddress, parseAbi, zeroAddress } from "viem";

export const ELYSIUM_CHAIN_ID = 99901 as const;
export const CHAIN_ID = ELYSIUM_CHAIN_ID;

export const PRIMARY_RPC = "https://rpc.elysium.kinetiq.xyz";
export const FALLBACK_RPC = "https://rpc.montramarkets.xyz";
export const ELYSIUM_RPC_URL = PRIMARY_RPC;
export const RPC_URLS = [PRIMARY_RPC, FALLBACK_RPC] as const;

export const EXPLORER_URL = "https://elysium.kinetiq.xyz";
export const ELYSIUM_EXPLORER_URL = EXPLORER_URL;
export const API_BASE_URL = "https://api.montramarkets.xyz";
export const MONTRA_API_BASE_URL = API_BASE_URL;

/** Montra's public registry. The composite factory is stored under this key. */
export const PINNED_REGISTRY = getAddress(
  "0xF1E2FA75422F889e565F3142bdbf60B28dce2aa7",
);
export const REGISTRY_ADDRESS = PINNED_REGISTRY;
export const COMPOSITE_FACTORY_REGISTRY_KEY = "compositeFactory";

/**
 * Last observed factory, supplied as a convenience for UI code. Verification
 * resolves the registry first; this value is never treated as proof by itself.
 */
export const COMPOSITE_FACTORY_ADDRESS = getAddress(
  "0x8263E6DA770ee872c48A57E934Fc633f519205ab",
);
export const POOL_MANAGER_ADDRESS = getAddress(
  "0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1",
);
export const DEAD_ADDRESS = getAddress(
  "0x000000000000000000000000000000000000dEaD",
);
export const ZERO_ADDRESS = zeroAddress;

export const ONE_SHARE_WEI = 10n ** 18n;
export const DUST_THRESHOLD_WEI = 1_000_000_000_000_000n; // 1e15 share-wei
export const BPS_DENOMINATOR = 10_000n;
export const DIRECTORY_PAGE_SIZE = 100;
export const DEFAULT_MIN_SHARED = 2;
export const FLAGSHIP_VERIFICATION_COUNT = 4;

export const ELYSIUM = defineChain({
  id: ELYSIUM_CHAIN_ID,
  name: "Elysium",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: [...RPC_URLS] } },
  blockExplorers: {
    default: { name: "Elysium Explorer", url: EXPLORER_URL },
  },
});

/** The registry is a bytes32-keyed address book, not a compositeFactory() getter. */
export const REGISTRY_ABI = parseAbi([
  "function get(bytes32 key) view returns (address)",
]);

export const FACTORY_ABI = parseAbi([
  "function isComposite(address composite) view returns (bool)",
]);

export const COMPOSITE_ABI = parseAbi([
  "function assets() view returns (address[])",
  "function claimMask() view returns (uint256)",
  "function previewRedeem(uint256 shares) view returns (uint256[] amountsOut)",
]);
