/** Filtering, sorting and summarising demo findings. Pure functions, unit tested. */
import type { DemoFinding, DemoResult } from "@getnyx/schemas";
import { baseRule } from "./rules";

export type TriageStatus = "unreviewed" | "confirmed" | "false_positive" | "accepted_risk";
export const TRIAGE_LABEL: Record<TriageStatus, string> = {
  unreviewed: "Not reviewed",
  confirmed: "Confirmed",
  false_positive: "False positive",
  accepted_risk: "Accepted risk",
};
export type Triage = Record<string, { status: TriageStatus; note: string }>;

export type Filters = {
  severities: string[];
  rule: string;
  confidence: string;
  path: string;
  triage: TriageStatus | "";
  flowOnly: boolean;
  sort: "rank" | "severity" | "path";
};
export const DEFAULT_FILTERS: Filters = { severities: [], rule: "", confidence: "", path: "", triage: "", flowOnly: false, sort: "rank" };

const SEV_ORDER: Record<string, number> = { High: 0, Medium: 1, Low: 2, Info: 3 };

export function applyFilters(findings: DemoFinding[], f: Filters, triage: Triage): DemoFinding[] {
  const q = f.path.trim().toLowerCase();
  const out = findings.filter((x) => {
    if (f.severities.length && !f.severities.includes(x.severity)) return false;
    if (f.rule && baseRule(x.rule) !== f.rule) return false;
    if (f.confidence && (x.confidence ?? "none") !== f.confidence) return false;
    if (q && !x.path.toLowerCase().includes(q) && !(x.title ?? "").toLowerCase().includes(q)) return false;
    if (f.triage && (triage[x.id]?.status ?? "unreviewed") !== f.triage) return false;
    if (f.flowOnly && x.flow.length < 2) return false;
    return true;
  });
  const bySev = (a: DemoFinding, b: DemoFinding) => (SEV_ORDER[a.severity] ?? 9) - (SEV_ORDER[b.severity] ?? 9);
  const byPath = (a: DemoFinding, b: DemoFinding) => a.path.localeCompare(b.path) || (a.line ?? 0) - (b.line ?? 0);
  if (f.sort === "severity") out.sort((a, b) => bySev(a, b) || byPath(a, b));
  else if (f.sort === "path") out.sort(byPath);
  else out.sort((a, b) => (b.rank_score ?? -Infinity) - (a.rank_score ?? -Infinity) || bySev(a, b) || byPath(a, b));
  return out;
}

export function facets(result: DemoResult) {
  const rules = new Map<string, number>();
  const conf = new Map<string, number>();
  for (const x of result.findings) {
    const r = baseRule(x.rule);
    rules.set(r, (rules.get(r) ?? 0) + 1);
    const c = x.confidence ?? "none";
    conf.set(c, (conf.get(c) ?? 0) + 1);
  }
  return {
    rules: [...rules.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    confidences: [...conf.entries()],
  };
}

export function triageCounts(findings: DemoFinding[], triage: Triage): Record<TriageStatus, number> {
  const c: Record<TriageStatus, number> = { unreviewed: 0, confirmed: 0, false_positive: 0, accepted_risk: 0 };
  for (const x of findings) c[triage[x.id]?.status ?? "unreviewed"]++;
  return c;
}

/** The GitHub URL of a file and line at the scanned commit. */
export function sourceUrl(result: DemoResult, path: string, line: number | null): string {
  const p = path.split("/").map(encodeURIComponent).join("/");
  return `https://github.com/${result.target.repository}/blob/${result.target.commit}/${p}${line ? `#L${line}` : ""}`;
}

/** Session triage plus the findings it refers to, as a downloadable JSON document. */
export function triageExport(result: DemoResult, triage: Triage) {
  return {
    kind: "nyx-demo-triage",
    note: "Triage recorded in a browser session on demo.getnyx.io. It was never sent to a server.",
    target: result.target,
    scanner: result.scanner,
    origin: result.origin,
    job_id: result.job_id,
    exported_at: new Date().toISOString(),
    decisions: result.findings
      .filter((x) => triage[x.id] && (triage[x.id]!.status !== "unreviewed" || triage[x.id]!.note))
      .map((x) => ({ id: x.id, rule: x.rule, path: x.path, line: x.line, status: triage[x.id]!.status, note: triage[x.id]!.note })),
  };
}
