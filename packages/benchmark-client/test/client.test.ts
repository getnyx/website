import { describe, expect, it } from "vitest";
import { boards, filterCases, fmtFactor, history, latestPerDataset, rank, standing, type BenchmarkIndex } from "../src";
import { loadCases, loadIndex, loadRun } from "../src/node";

const index = loadIndex();

describe("benchmark client", () => {
  it("picks the newest run per dataset", () => {
    const latest = latestPerDataset(index, "stable");
    expect(new Set(latest.map((r) => r.dataset.id)).size).toBe(latest.length);
  });
  it("puts nightly Nyx beside the stable run", () => {
    const base = index.runs.find((r) => r.channel === "stable")!;
    const nightly = { ...base, run_id: base.run_id.replace("stable", "nightly"), channel: "nightly" as const, scanners: base.scanners.map((s) => ({ ...s, commit: "a".repeat(40) })) };
    const merged: BenchmarkIndex = { ...index, runs: [nightly, ...index.runs] };
    const b = boards(merged).find((x) => x.dataset.id === base.dataset.id)!;
    expect(b.rows.filter((r) => r.nightly).map((r) => r.id)).toEqual(["nyx"]);
    expect(b.rows.filter((r) => !r.nightly).length).toBe(base.scanners.length);
    const onlyNightly = boards({ ...index, runs: [nightly] })[0]!;
    expect(onlyNightly.rows.length).toBe(base.scanners.length);
  });
  it("ranks with nulls last and respects lower-is-better", () => {
    const m = (v: number | null) => ({ metrics: { tp: 0, fp: 0, tn: 0, fn: 0, errors: 0, skipped: 0, cases: 0, precision: v, recall: v, f1: v, fpr: v, youden_j: v } });
    const rows = [m(null), m(0.2), m(0.9)];
    expect(rank(rows, "f1").map((r) => r.metrics.f1)).toEqual([0.9, 0.2, null]);
    expect(rank(rows, "fpr").map((r) => r.metrics.fpr)).toEqual([0.2, 0.9, null]);
  });
  it("loads, validates and filters cases", () => {
    const run = index.runs[0]!;
    const full = loadRun(run.run_id);
    const cases = loadCases(run.run_id);
    const scanner = full.scanners[0]!.id;
    const fn = filterCases(cases.cases, { scanner, outcome: "FN" });
    expect(fn.length).toBe(full.scanners[0]!.metrics.overall.fn);
    expect(filterCases(cases.cases, { query: cases.cases[0]!.id }).length).toBeGreaterThan(0);
  });
  it("builds history series", () => {
    const run = index.runs[0]!;
    const h = history(index, run.dataset.id, run.channel, "f1");
    expect([...h.keys()].length).toBe(run.scanners.length);
  });
  it("summarises where Nyx stands", () => {
    const s = standing(index);
    expect(s.datasets.every((d) => !d.dataset.first_party)).toBe(true);
    for (const d of s.datasets) {
      expect(d.rank).toBeGreaterThanOrEqual(1);
      expect(d.rank).toBeLessThanOrEqual(d.field);
      expect(d.entries[0]).toBe(d.nyx);
    }
    expect(s.first).toBe(s.datasets.filter((d) => d.rank === 1 && d.nyx.value !== null).length);
    expect(standing(index, { firstParty: true }).datasets.length).toBeGreaterThanOrEqual(s.datasets.length);
    expect(fmtFactor(4.12)).toBe("4.1×");
    expect(fmtFactor(0.5)).toBe("2.0×");
  });
  it("refuses run ids that could escape the data directory", () => {
    expect(() => loadRun("../../etc")).toThrow();
  });
});
