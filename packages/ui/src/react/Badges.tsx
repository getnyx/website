import type { ReactNode } from "react";

export type SeverityLevel = "High" | "Medium" | "Low" | "Info";

const SEV_CLASS: Record<SeverityLevel, string> = {
  High: "nx-sev-high",
  Medium: "nx-sev-medium",
  Low: "nx-sev-low",
  Info: "nx-sev-info",
};

export function SeverityBadge({ severity }: { severity: SeverityLevel }) {
  return (
    <span className={`nx-badge ${SEV_CLASS[severity]}`}>
      <span className="nx-dot" aria-hidden="true" />
      {severity}
    </span>
  );
}

export function ConfidenceBadge({ confidence }: { confidence: "High" | "Medium" | "Low" | null }) {
  if (!confidence) return null;
  return <span className="nx-badge" title="Confidence reported by the scanner">{confidence} confidence</span>;
}

export type StatusTone = "ok" | "warn" | "error" | "pending" | "neutral";
const TONE_COLOR: Record<StatusTone, string> = {
  ok: "var(--nx-low)",
  warn: "var(--nx-medium)",
  error: "var(--nx-high)",
  pending: "var(--nx-accent)",
  neutral: "var(--nx-muted)",
};

/** A coloured dot with a text label; the label carries the meaning, the colour only repeats it. */
export function StatusIndicator({ tone, children, pulse = false }: { tone: StatusTone; children: ReactNode; pulse?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm" role="status">
      <span
        className={`nx-dot ${pulse ? "motion-safe:animate-pulse" : ""}`}
        style={{ color: TONE_COLOR[tone] }}
        aria-hidden="true"
      />
      <span>{children}</span>
    </span>
  );
}
