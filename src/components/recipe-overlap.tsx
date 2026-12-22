"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Layers3 } from "lucide-react";
import { formatTokenUnits, formatUsd, formatWei } from "@/lib/math";
import type { CompositeCard, OverlapPair, RecipeLookThrough } from "@/lib/types";
import { Badge, StatePanel, compactUsd, formatDateTime, shortAddress } from "@/components/ui";

function pairKey(a: string, b: string) {
  return [a.toLowerCase(), b.toLowerCase()].sort().join("|");
}

function units(value: string | null | undefined) {
  if (value === null || value === undefined) return "unavailable";
  try {
    return formatWei(value, 18, { maxFractionDigits: 2, group: true });
  } catch {
    return "unavailable";
  }
}

export function RecipeOverlap({
  composites,
  flagships,
  overlaps,
  recipeAddress,
  recipe,
  recipeLoading,
  recipeError,
  onRecipeChange,
}: {
  composites: CompositeCard[];
  flagships: CompositeCard[];
  overlaps: OverlapPair[];
  recipeAddress: string;
  recipe: RecipeLookThrough | null;
  recipeLoading: boolean;
  recipeError: string | null;
  onRecipeChange: (address: string) => void;
}) {
  const [minShared, setMinShared] = useState(2);
  const [pairA, setPairA] = useState("");
  const [pairB, setPairB] = useState("");
  const [compareAddresses, setCompareAddresses] = useState<string[]>([]);
  const [compareMessage, setCompareMessage] = useState("");

  const symbolCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of composites) {
      const sym = (item.symbol || "").toLowerCase();
      counts.set(sym, (counts.get(sym) ?? 0) + 1);
    }
    return counts;
  }, [composites]);

  const displayLabel = (item: CompositeCard) => {
    const sym = item.symbol || shortAddress(item.address);
    const isDup = (symbolCounts.get((item.symbol || "").toLowerCase()) ?? 0) > 1;
    return isDup ? `${sym} (${item.address.slice(2, 6)})` : sym;
  };

  const flagshipAddresses = useMemo(() => new Set(flagships.map((item) => item.address)), [flagships]);
  const allPairMap = useMemo(() => new Map(overlaps.map((pair) => [pairKey(pair.a, pair.b), pair])), [overlaps]);
  const visiblePairs = useMemo(() => overlaps.filter((pair) => pair.sharedCount >= minShared), [overlaps, minShared]);
  const pairMap = useMemo(() => new Map(visiblePairs.map((pair) => [pairKey(pair.a, pair.b), pair])), [visiblePairs]);
  const compositeByAddress = useMemo(() => new Map(composites.map((item) => [item.address, item])), [composites]);

  useEffect(() => {
    if (!composites.length) return;
    const activePool = visiblePairs.length ? visiblePairs : overlaps;
    const currentInVisible = pairA && pairB && pairA !== pairB && pairMap.has(pairKey(pairA, pairB));
    if (currentInVisible) return;
    const flagshipPair = activePool.find((pair) => flagshipAddresses.has(pair.a) && flagshipAddresses.has(pair.b));
    const fallback = activePool[0];
    const nextA = flagshipPair?.a ?? fallback?.a ?? composites[0].address;
    const nextB = flagshipPair?.b ?? fallback?.b ?? composites[1]?.address ?? composites[0].address;
    setPairA(nextA);
    setPairB(nextB);
  }, [composites, visiblePairs, overlaps, flagshipAddresses, pairMap, pairA, pairB]);

  useEffect(() => {
    const valid = flagships.map((item) => item.address);
    setCompareAddresses((current) => {
      const kept = current.filter((address) => valid.includes(address));
      return kept.length >= 2 ? kept : valid.slice(0, 2);
    });
  }, [flagships]);

  const selectedPair = pairMap.get(pairKey(pairA, pairB));
  const selectedUnfilteredPair = allPairMap.get(pairKey(pairA, pairB));
  const selectedA = compositeByAddress.get(pairA);
  const selectedB = compositeByAddress.get(pairB);
  const recipeOptions = composites.map((item) => ({ address: item.address, label: displayLabel(item) }));

  function toggleCompare(address: string) {
    setCompareMessage("");
    setCompareAddresses((current) => {
      if (current.includes(address)) {
        if (current.length <= 2) {
          setCompareMessage("Keep at least 2 composites in the comparison");
          return current;
        }
        return current.filter((item) => item !== address);
      }
      if (current.length >= 4) {
        setCompareMessage("Compare up to 4 composites");
        return current;
      }
      return [...current, address];
    });
  }

  const compareItems = compareAddresses.map((address) => compositeByAddress.get(address)).filter((item): item is CompositeCard => Boolean(item));

  return (
    <div>
      <article className="card matrix-card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Recipe Overlap Matrix <Badge tone="good">{composites.length} COMPOSITES · {visiblePairs.length} PAIRS</Badge></h2>
            <p className="card-sub">
              Core directory legs joined by lowercase contract address (on-chain assets() may also include reward legs for reward-accruing baskets). Click or press Enter on a cell to inspect.
            </p>
          </div>
          <div className="matrix-controls">
            <label className="switch-label">
              <input type="checkbox" checked={minShared === 2} onChange={(event) => setMinShared(event.target.checked ? 2 : 1)} />
              <span className="switch-track" aria-hidden="true" />
              <span className="mono">sharedCount ≥ 2</span>
            </label>
          </div>
        </div>
        <div className="matrix-scroll">
          <table className="matrix-table" aria-label={`Recipe overlap matrix for ${composites.length} composites`}>
            <thead>
              <tr>
                <th className="matrix-corner">Composite</th>
                {composites.map((item) => <th key={item.address} title={`${item.symbol || "unnamed"} · ${shortAddress(item.address)}`}><span>{displayLabel(item)}</span></th>)}
              </tr>
            </thead>
            <tbody>
              {composites.map((row, rowIndex) => (
                <tr key={row.address}>
                  <th title={`${row.name || row.symbol} · ${row.address}`}>{displayLabel(row)}</th>
                  {composites.map((col, colIndex) => {
                    if (rowIndex === colIndex) return <td key={col.address} className="mcell diag" title={`${displayLabel(row)} recipe`}>·</td>;
                    const pair = allPairMap.get(pairKey(row.address, col.address));
                    const count = pair?.sharedCount ?? 0;
                    const hot = flagshipAddresses.has(row.address) && flagshipAddresses.has(col.address);
                    const dim = minShared === 2 && count === 1;
                    const classes = ["mcell", count === 0 || dim ? "zero" : `heat-${Math.min(5, count)}`, dim ? "dim" : "", hot ? "pair-hot" : ""].filter(Boolean).join(" ");
                    const weightText = pair
                      ? (pair.sharedMinWeightBps == null ? "weights unavailable" : `sharedMinWeightBps ${pair.sharedMinWeightBps}`)
                      : "";
                    const detail = pair
                      ? `${displayLabel(row)} × ${displayLabel(col)} · ${count} shared leg${count === 1 ? "" : "s"} · ${weightText} · ${pair.sharedSymbols.join(", ")}${dim ? " (filtered out by sharedCount ≥ 2)" : ""}`
                      : `${displayLabel(row)} × ${displayLabel(col)} · no shared core legs`;
                    const selectCell = () => {
                      if (dim) setMinShared(1);
                      setPairA(row.address);
                      setPairB(col.address);
                    };
                    return (
                      <td
                        key={col.address}
                        className={classes}
                        title={detail}
                        role="button"
                        tabIndex={0}
                        aria-label={detail}
                        onClick={selectCell}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            selectCell();
                          }
                        }}
                      >
                        {dim ? "·" : count || ""}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="matrix-foot">
          <div className="heat-legend"><span>0</span><i style={{ background: "transparent" }} /><i style={{ background: "rgba(213,255,95,.13)" }} /><i style={{ background: "rgba(213,255,95,.25)" }} /><i style={{ background: "rgba(213,255,95,.43)" }} /><i style={{ background: "rgba(213,255,95,.66)" }} /><i style={{ background: "var(--accent)" }} /><span>4+ shared legs</span></div>
          <span className="mono">JOIN KEY · CONTRACT ADDRESS</span>
        </div>
      </article>

      <div className="pair-strip">
        <div className="pair-selects">
          <label className="sr-only" htmlFor="pairA">First composite</label>
          <select id="pairA" value={pairA} onChange={(event) => setPairA(event.target.value)}>
            {composites.map((item) => <option key={item.address} value={item.address}>{displayLabel(item)}</option>)}
          </select>
          <span>×</span>
          <label className="sr-only" htmlFor="pairB">Second composite</label>
          <select id="pairB" value={pairB} onChange={(event) => setPairB(event.target.value)}>
            {composites.map((item) => <option key={item.address} value={item.address}>{displayLabel(item)}</option>)}
          </select>
        </div>
        <div className="pair-detail">
          {selectedA && selectedB && pairA !== pairB ? (
            <>
              <span className="big">{displayLabel(selectedA)} <span className="muted">×</span> {displayLabel(selectedB)}</span>
              {selectedPair ? (
                <>
                  <Badge tone="good">{selectedPair.sharedCount} SHARED LEG{selectedPair.sharedCount === 1 ? "" : "S"}</Badge>
                  <Badge tone={selectedPair.hasMissingWeight ? "warn" : "neutral"}>
                    sharedMinWeightBps · {selectedPair.sharedMinWeightBps == null ? "unavailable" : selectedPair.sharedMinWeightBps}
                  </Badge>
                  {selectedPair.sharedSymbols.map((symbol) => <span key={symbol} className="token-chip">{symbol}</span>)}
                </>
              ) : selectedUnfilteredPair ? (
                <span className="muted" style={{ fontSize: 11 }}>
                  {selectedUnfilteredPair.sharedCount} shared leg ({selectedUnfilteredPair.sharedSymbols.join(", ")}) hidden by sharedCount ≥ {minShared} filter.
                </span>
              ) : (
                <span className="muted" style={{ fontSize: 11 }}>No core-leg contract-address intersection.</span>
              )}
            </>
          ) : (
            <span className="muted">Choose two different composites to inspect overlap.</span>
          )}
        </div>
      </div>

      <div className="recipe-bottom-grid">
        <article className="card">
          <div className="card-head">
            <div>
              <h2 className="card-title">Aggregate Contract Holdings Look-Through</h2>
              <p className="card-sub">Total assets held by the composite contract (not per-share value). Exact arithmetic over display-only API prices.</p>
            </div>
            <select value={recipeAddress} onChange={(event) => onRecipeChange(event.target.value)} style={{ maxWidth: 170 }} aria-label="Composite to inspect">
              {recipeOptions.map((item) => <option key={item.address} value={item.address}>{item.label}</option>)}
            </select>
          </div>
          <div className="card-body">
            {recipeError ? (
              <StatePanel title="Look-through unavailable" action={<AlertTriangle size={22} className="warning" />}>{recipeError}</StatePanel>
            ) : recipeLoading || !recipe ? (
              <StatePanel title="Loading look-through" action={<span className="spinner" />}>Fetching live recipe balances and prices.</StatePanel>
            ) : (
              <>
                <div className="recipe-meta">
                  <Badge tone={recipe.allPriced ? "good" : "warn"}>
                    {recipe.trustedValuedCount}/{recipe.totalLegs} trusted valued{recipe.untrustedPricedCount ? ` · ${recipe.untrustedPricedCount} untrusted` : ""}
                  </Badge>
                  <Badge tone="neutral">asOfBlock · {recipe.asOfBlock?.toLocaleString("en-US") ?? "unavailable"}</Badge>
                  <Badge tone="neutral">usdAt · {formatDateTime(recipe.usdAtMin)} to {formatDateTime(recipe.usdAtMax)}</Badge>
                  <Badge tone="neutral">
                    trusted holdings · {formatUsd(recipe.trustedTotalUsdExact)}
                  </Badge>
                  {recipe.untrustedPricedCount > 0 ? (
                    <Badge tone="warn">untrusted legs · {formatUsd(recipe.untrustedTotalUsdExact)}</Badge>
                  ) : null}
                  {recipe.rewardsInsideCount > 0 ? (
                    <Badge tone="neutral">rewardsInside · {recipe.rewardsInsideCount} (not double-counted)</Badge>
                  ) : null}
                </div>
                <table className="data-table">
                  <thead><tr><th>Leg</th><th className="num">Balance</th><th className="num">Display Price</th><th className="num">Holdings Value</th><th>Weight</th></tr></thead>
                  <tbody>
                    {recipe.legs.map((leg) => {
                      const balance = leg.balanceWei ?? leg.balance;
                      const value = leg.valueUsdExact ?? leg.valueUsd;
                      return (
                        <tr key={leg.address}>
                          <td>
                            <strong>{leg.symbol || shortAddress(leg.address)}</strong>
                            {leg.trusted === false ? <span className="status-badge untrusted" style={{ marginLeft: 6 }}>untrusted</span> : null}
                            <div className="address">{shortAddress(leg.address)}</div>
                          </td>
                          <td className="num">{balance == null || leg.decimals == null ? <span className="unavailable">unavailable</span> : formatTokenUnits(balance, leg.decimals, "", { maxFractionDigits: 4, group: true })}</td>
                          <td className="num">{leg.usd == null ? <span className="unavailable">unavailable</span> : formatUsd(leg.usd)}</td>
                          <td className="num"><strong>{value == null ? <span className="unavailable">unavailable</span> : formatUsd(value)}</strong></td>
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <div className="weight-bar"><i style={{ width: `${leg.weightBps == null ? 0 : Math.min(100, leg.weightBps / 100)}%` }} /></div>
                              <span className="mono muted">{leg.weightBps == null ? "unavailable" : `${(leg.weightBps / 100).toFixed(0)}%`}</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </>
            )}
          </div>
        </article>

        <article className="card">
          <div className="card-head">
            <div>
              <h2 className="card-title">Compare 2–4 Composite Side-by-Side</h2>
              <p className="card-sub">Choose flagships to compare structure and published liquidity.</p>
            </div>
            <Badge tone="neutral">{compareItems.length} SELECTED</Badge>
          </div>
          <div className="card-body">
            <div className="compare-chips">
              {flagships.map((item) => (
                <button
                  key={item.address}
                  type="button"
                  className="compare-chip"
                  aria-pressed={compareAddresses.includes(item.address)}
                  disabled={!compareAddresses.includes(item.address) && compareAddresses.length >= 4}
                  onClick={() => toggleCompare(item.address)}
                >
                  {item.symbol || shortAddress(item.address)}
                </button>
              ))}
            </div>
            {compareMessage ? <p className="form-error" role="status">{compareMessage}</p> : null}
            {compareItems.length >= 2 ? (
              <table className="data-table compare-table">
                <thead><tr><th>Metric</th>{compareItems.map((item) => <th key={item.address} className="num">{item.symbol || shortAddress(item.address)}</th>)}</tr></thead>
                <tbody>
                  <tr><td>Published heldUsd</td>{compareItems.map((item) => <td key={item.address} className="num"><strong>{compactUsd(item.heldUsd)}</strong></td>)}</tr>
                  <tr><td>Pool depth</td>{compareItems.map((item) => <td key={item.address} className="num"><strong>{units(item.pool?.depthHype)}</strong></td>)}</tr>
                  <tr><td>24h volume</td>{compareItems.map((item) => <td key={item.address} className="num"><strong>{units(item.pool?.volume24hHype)}</strong></td>)}</tr>
                  <tr><td>Supply</td>{compareItems.map((item) => <td key={item.address} className="num"><strong>{units(item.supplyWei ?? item.supply)}</strong></td>)}</tr>
                  <tr><td>Recipe legs</td>{compareItems.map((item) => <td key={item.address} className="num"><strong>{item.legs.length}</strong></td>)}</tr>
                  <tr><td>Trust status</td>{compareItems.map((item) => <td key={item.address} className="num"><strong style={{ color: item.trusted === true ? "var(--accent)" : "var(--warning)" }}>{item.trusted === true ? "trusted" : item.trusted === false ? "trusted=false" : "unavailable"}</strong></td>)}</tr>
                </tbody>
              </table>
            ) : (
              <StatePanel title="Not enough flagships" action={<Layers3 size={22} className="accent" />}>At least two eligible flagships are needed for comparison.</StatePanel>
            )}
          </div>
        </article>
      </div>
    </div>
  );
}
