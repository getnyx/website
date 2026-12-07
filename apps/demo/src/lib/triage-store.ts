/**
 * Triage lives in sessionStorage only: it is scoped to this tab, keyed by the
 * scanned commit, and never sent anywhere.
 */
import type { DemoResult } from "@getnyx/schemas";
import type { Triage, TriageStatus } from "./findings";

const STATUSES: TriageStatus[] = ["unreviewed", "confirmed", "false_positive", "accepted_risk"];
const key = (r: DemoResult) => `nyx-demo-triage:${r.target.id}:${r.target.commit}:${r.job_id ?? "preloaded"}`;

export function loadTriage(r: DemoResult): Triage {
  try {
    const raw = sessionStorage.getItem(key(r));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const ids = new Set(r.findings.map((f) => f.id));
    const out: Triage = {};
    for (const [id, v] of Object.entries(parsed as Record<string, { status?: unknown; note?: unknown }>)) {
      if (!ids.has(id) || !v || !STATUSES.includes(v.status as TriageStatus)) continue;
      out[id] = { status: v.status as TriageStatus, note: typeof v.note === "string" ? v.note.slice(0, 2000) : "" };
    }
    return out;
  } catch {
    return {};
  }
}

export function saveTriage(r: DemoResult, t: Triage) {
  try {
    sessionStorage.setItem(key(r), JSON.stringify(t));
  } catch {
    /* storage full or blocked: triage still works for this page view */
  }
}

export function clearTriage(r: DemoResult) {
  try {
    sessionStorage.removeItem(key(r));
  } catch {
    /* ignore */
  }
}
