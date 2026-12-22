import type { ReactNode } from "react";

export function cx(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(" ");
}

export function compactUsd(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === "") return "unavailable";
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return "unavailable";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(numeric);
}

export function compactNumber(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === "") return "unavailable";
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return "unavailable";
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(numeric);
}

export function shortAddress(address: string | null | undefined) {
  if (!address) return "unavailable";
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function formatDateTime(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === "") return "unavailable";
  const date = typeof value === "string"
    ? new Date(value)
    : new Date(value < 1_000_000_000_000 ? value * 1000 : value);
  if (Number.isNaN(date.getTime())) return "unavailable";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZoneName: "short",
  }).format(date);
}

export function formatChartTime(value: number) {
  const ms = value < 1_000_000_000_000 ? value * 1000 : value;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(ms));
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "good" | "warn" }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function StatePanel({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="state-panel" role="status">
      <div>
        <div style={{ display: "flex", justifyContent: "center" }}>{action}</div>
        <h2>{title}</h2>
        <div className="state-copy">{children}</div>
      </div>
    </div>
  );
}

export function LoadingBlocks() {
  return (
    <div className="space-y-3" aria-label="Loading live data">
      <div className="skeleton" style={{ width: "42%", height: 28 }} />
      <div className="skeleton" style={{ width: "100%", height: 120 }} />
      <div className="skeleton" style={{ width: "76%", height: 120 }} />
    </div>
  );
}
