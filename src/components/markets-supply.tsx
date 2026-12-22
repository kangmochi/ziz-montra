"use client";

import { useMemo, useState } from "react";
import { isAddress } from "viem";
import { AlertTriangle, Search, WalletCards } from "lucide-react";
import { fetchWalletExposure } from "@/lib/montra-api";
import { formatTokenUnits, formatUsd, formatWei } from "@/lib/math";
import type { CompositeCard, SupplySplit, WalletExposure } from "@/lib/types";
import { Badge, StatePanel, compactUsd, formatDateTime, shortAddress } from "@/components/ui";

const CURATOR_ADDRESS = "0x545cdede2d7793a88a9d0f2818c01398aa1dfbff";

function pct(value: number | null | undefined) {
  return value == null ? "unavailable" : `${value.toFixed(2)}%`;
}

function supplyUnits(value: string | null | undefined) {
  if (value == null) return "unavailable";
  try {
    return formatWei(value, 18, { maxFractionDigits: 2, group: true });
  } catch {
    return "unavailable";
  }
}

export function MarketsSupply({
  composites,
  flagships,
  supplies,
  selectedAddress,
  onSelectAddress,
}: {
  composites: CompositeCard[];
  flagships: CompositeCard[];
  supplies: Record<string, SupplySplit>;
  selectedAddress: string;
  onSelectAddress: (address: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [wallet, setWallet] = useState("");
  const [walletResult, setWalletResult] = useState<WalletExposure | null>(null);
  const [walletLoading, setWalletLoading] = useState(false);
  const [walletError, setWalletError] = useState("");

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return composites.filter((item) => {
      const matchesQuery = !normalized || item.symbol.toLowerCase().includes(normalized) || item.name.toLowerCase().includes(normalized) || item.address.includes(normalized);
      const matchesFilter = filter === "all"
        || (filter === "trusted" && item.trusted === true)
        || (filter === "untrusted" && item.trusted === false)
        || (filter === "unavailable" && (item.pool == null || item.heldUsd == null || (item.supplyWei ?? item.supply) == null));
      return matchesQuery && matchesFilter;
    });
  }, [composites, query, filter]);

  async function inspectWallet(address: string) {
    setWalletError("");
    if (!isAddress(address)) {
      setWalletError("Enter a valid 0x wallet address");
      setWalletResult(null);
      return;
    }
    setWalletLoading(true);
    try {
      setWalletResult(await fetchWalletExposure(address));
    } catch (error) {
      setWalletResult(null);
      setWalletError(error instanceof Error ? error.message : String(error));
    } finally {
      setWalletLoading(false);
    }
  }

  return (
    <div>
      <article className="card pool-card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Pool vs Other Holders Supply Split</h2>
            <p className="card-sub">Supply location across Uniswap v4 pools, locked/dead, creator, and other holders (non-pool, non-creator accounts per Montra API labels).</p>
          </div>
          <Badge tone="good">UNISWAP V4 · POOL-HELD</Badge>
        </div>
        <div className="card-body">
          <div className="pool-legend">
            <span className="legend-item"><i className="legend-swatch block" style={{ color: "var(--accent)" }} />Uniswap v4 pools</span>
            <span className="legend-item"><i className="legend-swatch block" style={{ color: "#505950" }} />Locked / Dead</span>
            <span className="legend-item"><i className="legend-swatch block" style={{ color: "var(--ink)" }} />Creator</span>
            <span className="legend-item"><i className="legend-swatch block" style={{ color: "var(--warning)" }} />Other holders</span>
          </div>
          <div>
            {flagships.map((item) => {
              const split = supplies[item.address];
              const values = [split?.poolPct, split?.lockedPct, split?.creatorPct, split?.walletFloatPct];
              const available = Boolean(split?.hasIndependentTotalSupply) && values.every((value) => value != null);
              return (
                <button key={item.address} type="button" className="pool-row" style={{ width: "100%", background: "transparent", border: 0, padding: 0, cursor: "pointer", textAlign: "left" }} onClick={() => onSelectAddress(item.address)}>
                  <span className="pool-name" style={{ color: item.address === selectedAddress ? "var(--accent)" : "var(--ink)" }}>
                    {item.symbol || shortAddress(item.address)}
                    {split ? (
                      <span className="address" style={{ display: "block", marginTop: 2 }}>
                        dust {split.dustCount} · unacc {split.unaccountedWei === "0" ? "0" : supplyUnits(split.unaccountedWei)}
                      </span>
                    ) : null}
                  </span>
                  <span className="pool-bar" role="img" aria-label={`${item.symbol}: pool ${pct(split?.poolPct)}, locked ${pct(split?.lockedPct)}, creator ${pct(split?.creatorPct)}, other holders ${pct(split?.walletFloatPct)}`}>
                    {available ? (
                      <>
                        <span className="p-pool" style={{ width: `${split?.poolPct}%` }} title={`Uniswap v4 pools ${pct(split?.poolPct)}`} />
                        <span className="p-locked" style={{ width: `${split?.lockedPct}%` }} title={`Locked / Dead ${pct(split?.lockedPct)}`} />
                        <span className="p-creator" style={{ width: `${split?.creatorPct}%` }} title={`Creator ${pct(split?.creatorPct)}`} />
                        <span className="p-float" style={{ width: `${split?.walletFloatPct}%` }} title={`Other holders ${pct(split?.walletFloatPct)}`} />
                      </>
                    ) : <span style={{ width: "100%", background: "var(--surface-3)" }} />}
                  </span>
                  <span className="pool-pct">{pct(split?.poolPct)}</span>
                </button>
              );
            })}
          </div>
          <p className="pool-note">Pool share is supply location, not a liquidity-depth claim. Other holders may include EOAs, contracts, or composites. Unaccounted supply and strict dust (&lt; 0.001 share) are shown per row; null fields remain <span className="unavailable">unavailable</span>.</p>
        </div>
      </article>

      <div className="market-grid">
        <article className="card">
          <div className="card-head">
            <div>
              <h2 className="card-title">Full Composite Directory <Badge tone="neutral">{filtered.length}</Badge></h2>
              <p className="card-sub">Null fields are shown as unavailable, never coerced to zero.</p>
            </div>
          </div>
          <div className="directory-controls">
            <input className="text-input" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search symbol, name, or address…" aria-label="Search composite directory" />
            <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter directory" style={{ width: "auto" }}>
              <option value="all">All records</option>
              <option value="trusted">Trusted</option>
              <option value="untrusted">Untrusted</option>
              <option value="unavailable">Unavailable</option>
            </select>
          </div>
          <div className="directory-scroll">
            <table className="data-table directory-table">
              <thead><tr><th>Composite</th><th>Address</th><th className="num">Held USD</th><th className="num">Supply</th><th className="num">Pool depth</th><th className="num">Legs</th><th>Status</th></tr></thead>
              <tbody>
                {filtered.length ? filtered.map((item) => {
                  const supply = item.supplyWei ?? item.supply;
                  return (
                    <tr key={item.address}>
                      <td><strong>{item.symbol || shortAddress(item.address)}</strong><div className="address">{item.name || "unnamed"}</div></td>
                      <td className="address" title={item.address}>{shortAddress(item.address)}</td>
                      <td className="num">{item.heldUsd == null ? <span className="unavailable">unavailable</span> : compactUsd(item.heldUsd)}</td>
                      <td className="num">{supply == null ? <span className="unavailable">unavailable</span> : supplyUnits(supply)}</td>
                      <td className="num">{item.pool?.depthHype == null ? <span className="unavailable">unavailable</span> : supplyUnits(item.pool.depthHype)}</td>
                      <td className="num">{item.legs.length}</td>
                      <td><span className={`status-badge ${item.trusted === true ? "trusted" : item.trusted === false ? "untrusted" : ""}`}><span className="dot" />{item.trusted === true ? "trusted" : item.trusted === false ? "untrusted" : "unavailable"}</span></td>
                    </tr>
                  );
                }) : <tr><td colSpan={7} style={{ textAlign: "center", padding: 28, color: "var(--muted)" }}>No records match this filter.</td></tr>}
              </tbody>
            </table>
          </div>
        </article>

        <article className="card">
          <div className="card-head">
            <div>
              <h2 className="card-title">Wallet Current-Exposure Lookup</h2>
              <p className="card-sub">Read-only view of held-now versus created shares.</p>
            </div>
            <Badge tone="neutral">NO PNL CLAIM</Badge>
          </div>
          <div className="card-body">
            <form className="wallet-form" onSubmit={(event) => { event.preventDefault(); void inspectWallet(wallet.trim()); }} noValidate>
              <input className="text-input mono" value={wallet} onChange={(event) => setWallet(event.target.value)} placeholder="0x wallet address" spellCheck={false} aria-label="Wallet address" />
              <button className="primary-btn" type="submit" disabled={walletLoading}>{walletLoading ? "Checking…" : "Lookup"}</button>
            </form>
            <p className="form-error" role="alert">{walletError}</p>
            <button className="ghost-btn" type="button" disabled={walletLoading} onClick={() => { setWallet(CURATOR_ADDRESS); void inspectWallet(CURATOR_ADDRESS); }}>Inspect Montra Curator (Read-Only)</button>
            <p className="wallet-note">No wallet connection, signing, or transaction. Held Now and Created are reported independently.</p>
            <div className="wallet-result">
              {walletLoading ? (
                <StatePanel title="Loading wallet exposure" action={<span className="spinner" />}>Fetching live held and created records.</StatePanel>
              ) : walletResult ? (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10 }}>
                    <strong style={{ fontSize: 12 }}>{shortAddress(walletResult.wallet)}</strong>
                    <Badge tone="good">{walletResult.held.length} HELD · {walletResult.created.length} CREATED</Badge>
                  </div>
                  <h3 className="eyebrow" style={{ margin: "14px 0 8px" }}>Held now</h3>
                  {walletResult.held.length ? (
                    <table className="data-table">
                      <thead><tr><th>Composite</th><th className="num">Balance</th><th className="num">Current USD</th></tr></thead>
                      <tbody>{walletResult.held.map((position) => {
                        const currentUsd = position.currentUsdExact ?? position.currentUsd ?? position.usd;
                        return (
                          <tr key={position.address}>
                            <td><strong>{position.symbol || shortAddress(position.address)}</strong><div className="address">{shortAddress(position.address)}</div></td>
                            <td className="num">{formatTokenUnits(position.balanceWei, 18, "", { maxFractionDigits: 4, group: true })}</td>
                            <td className="num">{currentUsd == null ? <span className="unavailable">unavailable</span> : formatUsd(currentUsd)}</td>
                          </tr>
                        );
                      })}</tbody>
                    </table>
                  ) : <p className="wallet-empty">No held-now positions returned.</p>}
                  <p className="wallet-note">Known held value: {formatUsd(walletResult.currentHeldUsdExact)}{walletResult.missingUsdCount ? ` · ${walletResult.missingUsdCount} position${walletResult.missingUsdCount === 1 ? "" : "s"} with unavailable USD` : ""}</p>

                  <h3 className="eyebrow" style={{ margin: "18px 0 8px" }}>Created</h3>
                  {walletResult.created.length ? (
                    <table className="data-table">
                      <thead><tr><th>Composite</th><th>Address</th><th className="num">Created at</th></tr></thead>
                      <tbody>{walletResult.created.map((item) => (
                        <tr key={item.address}>
                          <td><strong>{item.symbol || shortAddress(item.address)}</strong></td>
                          <td className="address">{shortAddress(item.address)}</td>
                          <td className="num">{formatDateTime(item.createdAt)}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  ) : <p className="wallet-empty">No created composites returned.</p>}
                </>
              ) : (
                <div className="wallet-empty" style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                  <WalletCards size={18} className="accent" style={{ marginTop: 2, flex: "none" }} />
                  <span>Enter an address or inspect the Montra curator to load current exposure.</span>
                </div>
              )}
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}
