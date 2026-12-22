"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Activity } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatWei } from "@/lib/math";
import type { CompositeCard, FlowReconciliation } from "@/lib/types";
import { Badge, StatePanel, compactNumber, compactUsd, formatChartTime } from "@/components/ui";

const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const compactFormat = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const navColors = ["#d5ff5f", "#ff9b7a", "#f2f1e8", "#8bb8ff", "#9aa298", "#ffd166", "#7bd88f", "#c7a8ff"];

function displayUnits(value: string | null | undefined) {
  if (value === null || value === undefined) return "unavailable";
  try {
    return `${formatWei(value, 18, { maxFractionDigits: 2, group: true })} HYPE`;
  } catch {
    return "unavailable";
  }
}

function chartPoints(flow: FlowReconciliation) {
  return flow.points.map((point) => ({
    t: point.t,
    label: formatChartTime(point.t),
    minted: Number(formatWei(point.mintedWei, 18, { maxFractionDigits: 4 })),
    redeemed: -Number(formatWei(point.redeemedWei, 18, { maxFractionDigits: 4 })),
    supply: point.supplyObservedWei === null
      ? null
      : Number(formatWei(point.supplyObservedWei, 18, { maxFractionDigits: 4 })),
    volumeHype: Number(formatWei(point.volumeHypeWei, 18, { maxFractionDigits: 4 })),
    usd: point.usd,
    trusted: point.trusted,
    pool: point.pool,
    premiumBps: point.premiumBps,
  }));
}

export function FlowPulse({
  flagships,
  flows,
  selectedAddress,
  onSelect,
  flowError,
}: {
  flagships: CompositeCard[];
  flows: Record<string, FlowReconciliation>;
  selectedAddress: string;
  onSelect: (address: string) => void;
  flowError: string | null;
}) {
  const [trustedNavOnly, setTrustedNavOnly] = useState(true);
  const selected = flagships.find((item) => item.address === selectedAddress) ?? flagships[0];
  const flow = selected ? flows[selected.address] : undefined;
  const flowData = useMemo(() => (flow ? chartPoints(flow) : []), [flow]);

  const navData = useMemo(() => {
    const usable = flagships.filter((item) => flows[item.address]?.points.length);
    if (!usable.length) return [];
    const timestamps = [...new Set(usable.flatMap((item) => flows[item.address].points.map((point) => point.t)))].sort((a, b) => a - b);
    const firstUsd = new Map(usable.map((item) => {
      const first = flows[item.address].points.find((point) =>
        point.usd !== null && point.usd !== 0 && (!trustedNavOnly || point.trusted === true),
      );
      return [item.address, first?.usd ?? null] as const;
    }));
    return timestamps.map((t) => {
      const row: Record<string, string | number | null> = { t, label: formatChartTime(t) };
      for (const item of usable) {
        const point = flows[item.address].points.find((candidate) => candidate.t === t);
        const baseline = firstUsd.get(item.address);
        const allowed = !trustedNavOnly || point?.trusted === true;
        row[item.address] = allowed && point?.usd != null && baseline != null && baseline !== 0 ? point.usd / baseline : null;
      }
      return row;
    });
  }, [flagships, flows, trustedNavOnly]);

  const actualHours = useMemo(() => {
    if (!flow || flow.points.length <= 1) return null;
    const toMs = (t: number) => (t < 1_000_000_000_000 ? t * 1000 : t);
    const spanMs = toMs(flow.points[flow.points.length - 1].t) - toMs(flow.points[0].t);
    return Math.round(spanMs / 3_600_000);
  }, [flow]);
  const untrustedSeriesNotes = useMemo(() => {
    return flagships
      .map((item) => {
        const count = flows[item.address]?.untrustedBuckets.length ?? 0;
        if (item.trusted === false) return `${item.symbol} (card trusted=false${count ? `, ${count} series buckets` : ""})`;
        if (count > 0) return `${item.symbol} (${count} untrusted series buckets)`;
        return null;
      })
      .filter((entry): entry is string => Boolean(entry));
  }, [flagships, flows]);

  if (!selected) {
    return <StatePanel title="No flagship available" action={<Activity size={22} className="accent" />}>The live directory did not return an eligible flagship composite.</StatePanel>;
  }

  return (
    <div>
      <div className="flagship-grid" aria-label="Flagship selector">
        {flagships.map((item) => {
          const active = item.address === selected.address;
          return (
            <button
              key={item.address}
              type="button"
              className="flagship"
              aria-pressed={active}
              onClick={() => onSelect(item.address)}
            >
              <div className="flagship-top">
                <span className="flagship-symbol">{item.symbol || "unnamed"}</span>
                <span
                  className={`trust-dot ${item.trusted === true ? "" : "false"}`}
                  title={item.trusted === true ? "trusted" : "trusted=false"}
                  aria-label={item.trusted === true ? "trusted" : "trusted=false"}
                />
              </div>
              <div className="flagship-value">{compactUsd(item.heldUsd)}</div>
              <div className="flagship-label">published heldUsd</div>
              <div className="flagship-stats">
                <div className="mini-stat"><span>Depth</span><strong>{displayUnits(item.pool?.depthHype)}</strong></div>
                <div className="mini-stat"><span>24h vol</span><strong>{displayUnits(item.pool?.volume24hHype)}</strong></div>
                <div className="mini-stat"><span>Holders</span><strong>{item.holders == null ? "unavailable" : item.holders.toLocaleString("en-US")}</strong></div>
                <div className="mini-stat"><span>Trust</span><strong style={{ color: item.trusted === true ? "var(--accent)" : "var(--warning)" }}>{item.trusted === true ? "trusted" : item.trusted === false ? "false" : "unavailable"}</strong></div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="chart-grid">
        <article className="card">
          <div className="card-head">
            <div>
              <h2 className="card-title">Primary Flow Reconciliation</h2>
              <p className="card-sub">Minted above zero · redeemed below zero · supply on right axis</p>
            </div>
            <Badge tone={flow?.isTrustedConsistent ? "good" : "warn"}>
              <span className="dot" />
              {flow
                ? flow.isTrustedConsistent
                  ? "API bucket consistency · residual 0 shares"
                  : flow.isConsistent
                    ? `arithmetic residual 0 · ${flow.untrustedBuckets.length} untrusted${flow.supplyForwardFilledCount ? ` · ${flow.supplyForwardFilledCount} imputed` : ""}`
                    : `residual ${formatWei(flow.residualWei, 18, { maxFractionDigits: 4, group: true })} shares`
                : "flow unavailable"}
            </Badge>
          </div>
          <div className="card-body">
            <div className="chart-legend" style={{ marginBottom: 8 }}>
              <span className="legend-item"><i className="legend-swatch block" style={{ color: "var(--accent)" }} />Minted shares</span>
              <span className="legend-item"><i className="legend-swatch block" style={{ color: "#687168" }} />Redeemed shares</span>
              <span className="legend-item"><i className="legend-swatch" style={{ color: "var(--ink)" }} />Supply</span>
            </div>
            {flowError ? (
              <StatePanel title="Flow data unavailable" action={<AlertTriangle size={22} className="warning" />}>{flowError}</StatePanel>
            ) : flow && flowData.length ? (
              <>
                <div className="chart-wrap">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={flowData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="var(--line)" strokeDasharray="3 6" vertical={false} />
                      <XAxis dataKey="label" stroke="var(--faint)" tick={{ fill: "var(--faint)", fontSize: 9 }} minTickGap={36} />
                      <YAxis yAxisId="left" stroke="var(--faint)" tick={{ fill: "var(--faint)", fontSize: 9 }} tickFormatter={(value) => compactFormat.format(Number(value))} />
                      <YAxis yAxisId="right" orientation="right" stroke="var(--faint)" tick={{ fill: "var(--faint)", fontSize: 9 }} tickFormatter={(value) => compactFormat.format(Number(value))} />
                      <Tooltip
                        contentStyle={{ background: "var(--surface-3)", border: "1px solid var(--line-strong)", borderRadius: 8, fontSize: 11 }}
                        labelStyle={{ color: "var(--muted)", marginBottom: 6 }}
                        formatter={(value, name) => [numberFormat.format(Math.abs(Number(value ?? 0))), String(name)]}
                      />
                      <Legend wrapperStyle={{ fontSize: 10, color: "var(--muted)" }} />
                      <Bar yAxisId="left" dataKey="minted" name="Minted shares" stackId="flow" fill="var(--accent)" maxBarSize={10} />
                      <Bar yAxisId="left" dataKey="redeemed" name="Redeemed shares" stackId="flow" fill="#687168" maxBarSize={10} />
                      <Line yAxisId="right" type="monotone" dataKey="supply" name="Supply" stroke="var(--ink)" strokeWidth={2} dot={false} connectNulls={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                <div className="chart-foot">
                  <span>{flowData.length} buckets · {flow.bucketSeconds / 3600}h · {actualHours ?? "unavailable"}h observed</span>
                  <span>requested {flow.range} · windowHours {flow.windowHours}</span>
                </div>
              </>
            ) : (
              <StatePanel title="No flow buckets" action={<Activity size={22} className="accent" />}>The series response did not contain any observed buckets.</StatePanel>
            )}
          </div>
        </article>

        <article className="card">
          <div className="card-head">
            <div>
              <h2 className="card-title">Flagship Normalized NAV Race</h2>
              <p className="card-sub">
                {trustedNavOnly
                  ? "Trusted observed USD only · untrusted & null buckets stay empty"
                  : "All observed USD including trusted=false buckets · null buckets stay empty"}
              </p>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <label className="switch-label" style={{ minHeight: 30, padding: "0 8px", fontSize: 10 }}>
                <input
                  type="checkbox"
                  checked={trustedNavOnly}
                  onChange={(event) => setTrustedNavOnly(event.target.checked)}
                />
                <span className="switch-track" aria-hidden="true" />
                <span className="mono">Trusted only</span>
              </label>
              <Badge tone="neutral">NO FORWARD-FILL</Badge>
            </div>
          </div>
          <div className="card-body">
            {navData.length ? (
              <>
                <div className="chart-wrap compact">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={navData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="var(--line)" strokeDasharray="3 6" vertical={false} />
                      <XAxis dataKey="label" stroke="var(--faint)" tick={{ fill: "var(--faint)", fontSize: 9 }} minTickGap={36} />
                      <YAxis stroke="var(--faint)" tick={{ fill: "var(--faint)", fontSize: 9 }} domain={["auto", "auto"]} tickFormatter={(value) => Number(value).toFixed(3)} />
                      <Tooltip
                        contentStyle={{ background: "var(--surface-3)", border: "1px solid var(--line-strong)", borderRadius: 8, fontSize: 11 }}
                        labelStyle={{ color: "var(--muted)", marginBottom: 6 }}
                        formatter={(value) => [value == null ? "unavailable" : Number(value).toFixed(4), "Normalized NAV"]}
                      />
                      <Legend wrapperStyle={{ fontSize: 10, color: "var(--muted)" }} />
                      {flagships.map((item, index) => {
                        const untrustedCount = flows[item.address]?.untrustedBuckets.length ?? 0;
                        const flagSuffix = item.trusted === false || untrustedCount > 0 ? " (has untrusted)" : "";
                        return (
                          <Line
                            key={item.address}
                            type="monotone"
                            dataKey={item.address}
                            name={`${item.symbol || "unnamed"}${flagSuffix}`}
                            stroke={navColors[index % navColors.length]}
                            strokeWidth={item.address === selected.address ? 2.8 : 1.7}
                            dot={false}
                            activeDot={{ r: 3 }}
                            connectNulls={false}
                          />
                        );
                      })}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="chart-foot">
                  <span>{untrustedSeriesNotes.length ? untrustedSeriesNotes.join(" · ") : "all observed flagship buckets trusted"}</span>
                  <span>null = missing observation</span>
                </div>
              </>
            ) : (
              <StatePanel title="NAV race unavailable" action={<AlertTriangle size={22} className="warning" />}>No raw observed USD points were returned for the flagship set.</StatePanel>
            )}
          </div>
        </article>
      </div>

      <article className="card volume-card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Secondary Volume <span className="mono accent">volumeHype</span></h2>
            <p className="card-sub">Separate unit: HYPE. Never mixed with the share axis.</p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Badge tone="neutral">WINDOW TOTAL <strong style={{ color: "var(--ink)", marginLeft: 4 }}>{flow ? displayUnits(flow.windowVolumeHypeWei) : "unavailable"}</strong></Badge>
            <span className="unit-pill">HYPE</span>
          </div>
        </div>
        <div className="card-body">
          {flow && flowData.length ? (
            <>
              <div className="chart-wrap short">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={flowData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="volumeFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.32} />
                        <stop offset="100%" stopColor="var(--accent)" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="var(--line)" strokeDasharray="3 6" vertical={false} />
                    <XAxis dataKey="label" stroke="var(--faint)" tick={{ fill: "var(--faint)", fontSize: 9 }} minTickGap={36} />
                    <YAxis stroke="var(--faint)" tick={{ fill: "var(--faint)", fontSize: 9 }} tickFormatter={(value) => compactFormat.format(Number(value))} />
                    <Tooltip
                      contentStyle={{ background: "var(--surface-3)", border: "1px solid var(--line-strong)", borderRadius: 8, fontSize: 11 }}
                      labelStyle={{ color: "var(--muted)", marginBottom: 6 }}
                      formatter={(value) => [`${numberFormat.format(Number(value ?? 0))} HYPE`, "volumeHype"]}
                    />
                    <Area type="monotone" dataKey="volumeHype" name="volumeHype" stroke="var(--accent)" strokeWidth={2} fill="url(#volumeFill)" connectNulls={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <div className="chart-foot"><span>{flowData.length} buckets · {flow.bucketSeconds / 3600}h</span><span>unit isolated from shares</span></div>
            </>
          ) : (
            <StatePanel title="Volume unavailable" action={<AlertTriangle size={22} className="warning" />}>No HYPE volume buckets were returned.</StatePanel>
          )}
        </div>
      </article>
    </div>
  );
}
