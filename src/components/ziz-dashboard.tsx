"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, ChartNoAxesCombined, Database, Layers3, RefreshCw } from "lucide-react";
import {
  computeRecipeOverlap,
  fetchDirectorySnapshot,
  fetchFlowReconciliation,
  fetchRecipeLookThrough,
  fetchSupplySplit,
} from "@/lib/montra-api";
import { verifyCompositeOnChain } from "@/lib/rpc";
import type {
  DirectorySnapshot,
  FlowReconciliation,
  RecipeLookThrough,
  RpcVerification,
  SupplySplit,
} from "@/lib/types";
import { FlowPulse } from "@/components/flow-pulse";
import { MarketsSupply } from "@/components/markets-supply";
import { ProvenanceRail } from "@/components/provenance-rail";
import { RecipeOverlap } from "@/components/recipe-overlap";
import { LoadingBlocks, StatePanel } from "@/components/ui";

type Tab = "flow" | "recipe" | "markets";

const tabItems: Array<{ id: Tab; label: string; icon: typeof Activity }> = [
  { id: "flow", label: "Flow & Pulse", icon: Activity },
  { id: "recipe", label: "Recipe & Overlap", icon: Layers3 },
  { id: "markets", label: "Markets & Supply", icon: ChartNoAxesCombined },
];

const headings: Record<Tab, { title: string; description: string; code: string }> = {
  flow: {
    title: "Flow & Pulse",
    description: "Published liquidity, normalized NAV, and share-flow reconciliation across four flagships",
    code: "01 / FLOW",
  },
  recipe: {
    title: "Recipe & Overlap",
    description: "Address-joined recipe overlap across the full directory, with look-through and side-by-side comparison",
    code: "02 / RECIPE",
  },
  markets: {
    title: "Markets & Supply",
    description: "Pool-held supply versus other holders, the full composite directory, and read-only wallet exposure",
    code: "03 / MARKETS",
  },
};

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function ZizDashboard() {
  const [activeTab, setActiveTab] = useState<Tab>("flow");
  const [directory, setDirectory] = useState<DirectorySnapshot | null>(null);
  const [flows, setFlows] = useState<Record<string, FlowReconciliation>>({});
  const [supplies, setSupplies] = useState<Record<string, SupplySplit>>({});
  const [selectedAddress, setSelectedAddress] = useState("");
  const [recipeAddress, setRecipeAddress] = useState("");
  const [recipe, setRecipe] = useState<RecipeLookThrough | null>(null);
  const [rpc, setRpc] = useState<RpcVerification | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [checkingRpc, setCheckingRpc] = useState(false);
  const [recipeLoading, setRecipeLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flowError, setFlowError] = useState<string | null>(null);
  const [recipeError, setRecipeError] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const flagships = useMemo(() => directory?.flagships.slice(0, 4) ?? [], [directory]);
  const overlaps = useMemo(() => (directory ? computeRecipeOverlap(directory.composites, 1) : []), [directory]);
  const selectedFlow = flows[selectedAddress];

  const loadDirectory = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const snapshot = await fetchDirectorySnapshot();
      setDirectory(snapshot);
      const flagshipSet = snapshot.flagships.slice(0, 4);
      setSelectedAddress((current) => flagshipSet.find((item) => item.address === current)?.address ?? flagshipSet[0]?.address ?? snapshot.composites[0]?.address ?? "");
      setRecipeAddress((current) => snapshot.composites.find((item) => item.address === current)?.address ?? flagshipSet[0]?.address ?? snapshot.composites[0]?.address ?? "");

      const [flowResults, supplyResults] = await Promise.all([
        Promise.allSettled(flagshipSet.map((item) => fetchFlowReconciliation(item.address, "30d"))),
        Promise.allSettled(flagshipSet.map((item) => fetchSupplySplit(item.address))),
      ]);
      const nextFlows: Record<string, FlowReconciliation> = {};
      const nextSupplies: Record<string, SupplySplit> = {};
      flowResults.forEach((result, index) => {
        if (result.status === "fulfilled") nextFlows[flagshipSet[index].address] = result.value;
      });
      supplyResults.forEach((result, index) => {
        if (result.status === "fulfilled") nextSupplies[flagshipSet[index].address] = result.value;
      });
      setFlows(nextFlows);
      setSupplies(nextSupplies);
      const failedFlows = flowResults.filter((result) => result.status === "rejected");
      setFlowError(failedFlows.length ? `Some flagship flow requests failed: ${messageOf((failedFlows[0] as PromiseRejectedResult).reason)}` : null);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    if (!directory || !selectedAddress) return;
    let cancelled = false;
    setCheckingRpc(true);
    setRpc(null);
    void verifyCompositeOnChain(selectedAddress, directory.config.factory ?? undefined)
      .then((result) => { if (!cancelled) setRpc(result); })
      .catch((caught) => {
        if (!cancelled) {
          setRpc({
            ok: false,
            rpcUrl: "unavailable",
            chainId: null,
            blockNumber: null,
            registryMatch: false,
            isComposite: false,
            claimMask: null,
            assets: [],
            previewRedeemOneShare: [],
            errors: [messageOf(caught)],
            registryFactory: null,
            factoryAddress: null,
          });
        }
      })
      .finally(() => { if (!cancelled) setCheckingRpc(false); });
    return () => { cancelled = true; };
  }, [directory, selectedAddress, refreshNonce]);

  useEffect(() => {
    if (!directory || !recipeAddress) return;
    let cancelled = false;
    setRecipeLoading(true);
    setRecipeError(null);
    setRecipe(null);
    void fetchRecipeLookThrough(recipeAddress)
      .then((result) => { if (!cancelled) setRecipe(result); })
      .catch((caught) => { if (!cancelled) setRecipeError(messageOf(caught)); })
      .finally(() => { if (!cancelled) setRecipeLoading(false); });
    return () => { cancelled = true; };
  }, [directory, recipeAddress, refreshNonce]);

  function refresh() {
    setRefreshNonce((value) => value + 1);
    void loadDirectory();
  }

  function selectFlagship(address: string) {
    setSelectedAddress(address);
    setRecipeAddress(address);
  }

  function activateTab(tab: Tab) {
    setActiveTab(tab);
  }

  const heading = headings[activeTab];

  return (
    <>
      <header className="topbar">
        <a className="brand" href="#" aria-label="Ziz home">
          <svg className="brand-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <rect x="1" y="1" width="30" height="30" rx="8" stroke="#3A433B" />
            <path d="M9 9h14L9 23h14" stroke="#D5FF5F" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="23" cy="9" r="2.2" fill="#F2F1E8" />
          </svg>
          <span className="brand-word">ziz</span>
        </a>
        <div className="product-line">Composite Flow &amp;<br />Recipe Intelligence</div>
        <nav className="tabs" role="tablist" aria-label="Ziz sections">
          {tabItems.map((item, index) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                id={`tab-${item.id}`}
                className="tab"
                role="tab"
                aria-selected={activeTab === item.id}
                aria-controls={`panel-${item.id}`}
                tabIndex={activeTab === item.id ? 0 : -1}
                onClick={() => activateTab(item.id)}
                onKeyDown={(event) => {
                  let next = index;
                  if (event.key === "ArrowRight") next = (index + 1) % tabItems.length;
                  else if (event.key === "ArrowLeft") next = (index - 1 + tabItems.length) % tabItems.length;
                  else if (event.key === "Home") next = 0;
                  else if (event.key === "End") next = tabItems.length - 1;
                  else return;
                  event.preventDefault();
                  activateTab(tabItems[next].id);
                  document.getElementById(`tab-${tabItems[next].id}`)?.focus();
                }}
              >
                <Icon size={13} style={{ display: "inline", verticalAlign: "-2px", marginRight: 6 }} />
                {item.label}
              </button>
            );
          })}
        </nav>
        <div className="chain-stack">
          <span className="live-dot" />
          <span>ELYSIUM 99901</span>
          <button className="primary-btn" type="button" onClick={refresh} disabled={loading || refreshing} style={{ display: "inline-flex", alignItems: "center", gap: 7, marginLeft: 4 }}>
            <RefreshCw size={13} className={refreshing ? "spin" : ""} style={refreshing ? { animation: "spin 800ms linear infinite" } : undefined} />
            {refreshing ? "Refreshing" : "Refresh Live Data"}
          </button>
        </div>
      </header>

      <div className="snapshot-bar">
        <div>
          <span className="eyebrow">Montra Holidays · Track 03 · Elysium 99901</span>
          <strong className="snapshot-title">Composite intelligence, without the noise</strong>
        </div>
        <div className="snapshot-meta">Live Montra API + direct Elysium RPC<br />Read-only · no wallet connection</div>
      </div>

      <div className="app-shell">
        <main className="main-column" id="main-content">
          {loading ? (
            <StatePanel title="Loading live Montra data" action={<span className="spinner" />}>
              <LoadingBlocks />
            </StatePanel>
          ) : error ? (
            <StatePanel title="Live data unavailable" action={<AlertTriangle size={22} className="warning" />}>
              {error}
              <div style={{ marginTop: 14 }}><button className="primary-btn" type="button" onClick={refresh}>Retry live fetch</button></div>
            </StatePanel>
          ) : directory && directory.composites.length === 0 ? (
            <StatePanel title="Directory is empty" action={<Database size={22} className="accent" />}>The Montra API returned no composite records.</StatePanel>
          ) : directory ? (
            <>
              <div className="section-heading">
                <div>
                  <h1>{heading.title}</h1>
                  <p>{heading.description}</p>
                </div>
                <span className="section-code">{heading.code}</span>
              </div>

              <div id={`panel-${activeTab}`} role="tabpanel" aria-labelledby={`tab-${activeTab}`}>
                {activeTab === "flow" ? (
                  <FlowPulse
                    flagships={flagships}
                    flows={flows}
                    selectedAddress={selectedAddress}
                    onSelect={selectFlagship}
                    flowError={selectedFlow ? null : flowError}
                  />
                ) : null}
                {activeTab === "recipe" ? (
                  <RecipeOverlap
                    composites={directory.composites}
                    flagships={flagships}
                    overlaps={overlaps}
                    recipeAddress={recipeAddress}
                    recipe={recipe}
                    recipeLoading={recipeLoading}
                    recipeError={recipeError}
                    onRecipeChange={setRecipeAddress}
                  />
                ) : null}
                {activeTab === "markets" ? (
                  <MarketsSupply
                    composites={directory.composites}
                    flagships={flagships}
                    supplies={supplies}
                    selectedAddress={selectedAddress}
                    onSelectAddress={selectFlagship}
                  />
                ) : null}
              </div>
            </>
          ) : null}
        </main>

        {directory ? (
          <ProvenanceRail directory={directory} flow={selectedFlow} rpc={rpc} checkingRpc={checkingRpc} />
        ) : null}
      </div>
    </>
  );
}
