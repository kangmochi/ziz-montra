import type { DirectorySnapshot, FlowReconciliation, RpcVerification } from "@/lib/types";
import { Badge, formatDateTime } from "@/components/ui";

function hostname(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export function ProvenanceRail({
  directory,
  flow,
  rpc,
  checkingRpc,
}: {
  directory: DirectorySnapshot;
  flow?: FlowReconciliation;
  rpc: RpcVerification | null;
  checkingRpc: boolean;
}) {
  const provenance = directory.provenance;
  return (
    <aside className="provenance" aria-label="Snapshot provenance and live RPC status">
      <div className="rail-head">
        <strong>Snapshot Provenance</strong>
        <Badge tone={rpc?.ok ? "good" : rpc ? "warn" : "neutral"}>
          <span className="dot" />
          {checkingRpc ? "Checking RPC" : rpc?.ok ? "RPC verified" : rpc ? "RPC issue" : "RPC pending"}
        </Badge>
      </div>
      <div className="rail-body">
        <div className="rail-row"><span>Chain</span><strong>Elysium 99901</strong></div>
        <div className="rail-row"><span>Fetched at</span><strong>{formatDateTime(provenance.fetchedAt)}</strong></div>
        <div className="rail-row"><span>As of block</span><strong>{provenance.asOfBlock?.toLocaleString("en-US") ?? "unavailable"}</strong></div>
        <div className="rail-row"><span>Indexer lag</span><strong>{provenance.indexerLagBlocks == null ? "unavailable" : `${provenance.indexerLagBlocks} blocks`}</strong></div>
        <div className="rail-row"><span>Snapshot</span><strong>{provenance.label}</strong></div>
        <div className={`rail-verdict${flow && !flow.isTrustedConsistent ? " is-warn" : ""}`}>
          <span className="eyebrow">Selected flow reconciliation</span>
          <strong>
            {flow
              ? flow.isTrustedConsistent
                ? "residual 0 shares"
                : flow.isConsistent
                  ? "arithmetic residual 0"
                  : "residual nonzero"
              : "flow unavailable"}
          </strong>
        </div>
        <div className="rail-counts">
          <div className="rail-count"><b>{provenance.nullPoolCount}</b><span>nullPool</span></div>
          <div className="rail-count"><b>{provenance.untrustedCount}</b><span>untrusted</span></div>
          <div className="rail-count"><b>{provenance.duplicateAddressCount}</b><span>duplicate<br />pagination</span></div>
        </div>
        {flow ? (
          <p className="rail-note">
            Selected flow: {flow.nullPoolBuckets.length} null-pool · {flow.untrustedBuckets.length} untrusted · {flow.supplyForwardFilledCount} imputed supply
          </p>
        ) : null}
        <div className="rpc-box">
          <strong className={rpc?.ok ? "accent" : rpc ? "warning" : "muted"}>
            {checkingRpc
              ? "Running live RPC verification…"
              : rpc?.ok
                ? `RPC verified · block #${rpc.blockNumber?.toLocaleString("en-US") ?? "unavailable"} · ${hostname(rpc.rpcUrl)}`
                : rpc
                  ? "RPC verification failed"
                  : "RPC verification pending"}
          </strong>
          {rpc && !rpc.ok ? <p>{rpc.errors[0] ?? "No error detail returned"}</p> : null}
          {rpc?.ok ? <p>Registry match, composite recognition, assets, claim mask, and preview redeem checked read-only.</p> : null}
        </div>
        <p className="rail-note">API fields and RPC checks come from a mixed snapshot (not persisted across reloads). Observed NAV and supply charts never forward-fill null values.</p>
      </div>
      <div className="rail-foot">LIVE DATA · READ-ONLY · NO WALLET CONNECTION</div>
    </aside>
  );
}
