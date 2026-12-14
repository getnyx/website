import { describe, expect, it } from "vitest";
import { boards, comparableRow, filterCases, fmtFactor, history, latestPerDataset, rank, standing, type BenchmarkIndex } from "../src";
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
  it("keeps the latest Nyx result when a newer nightly run only includes FindSecBugs", () => {
    const stable = index.runs.find((r) => r.channel === "stable" && r.dataset.id === "owasp-java")!;
    const findSecBugs = stable.scanners.find((s) => s.id === "findsecbugs")!;
    const nightly = {
      ...stable, channel: "nightly" as const,
      run_id: "20261214-012404-nightly-owasp-java-5bd4b5d2", created_at: "2026-12-14T01:24:04Z",
    };
    const findSecBugsOnly = {
      ...nightly, scanners: [findSecBugs],
      run_id: "20261214-012715-nightly-owasp-java-b0517160", created_at: "2026-12-14T01:27:15Z",
    };

    const [board] = boards({ ...index, runs: [stable, findSecBugsOnly, nightly] });
    expect(board!.nightly).toBe(nightly);
    expect(board!.rows.filter((r) => !r.nightly).map((r) => r.id)).toEqual(stable.scanners.map((s) => s.id));
    const nightlyRows = board!.rows.filter((r) => r.nightly);
    expect(nightlyRows).toMatchObject([{ id: "nyx", run_id: nightly.run_id }]);
    expect(comparableRow(nightlyRows[0]!, board!)).toBe(true);

    const [nightlyOnly] = boards({ ...index, runs: [findSecBugsOnly, nightly] });
    expect(nightlyOnly!.nightly).toBe(findSecBugsOnly);
    expect(nightlyOnly!.rows).toMatchObject([{ id: "findsecbugs", run_id: findSecBugsOnly.run_id }]);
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
    const scannerNames = new Set(index.runs
      .filter((r) => r.dataset.id === run.dataset.id && r.channel === run.channel)
      .flatMap((r) => r.scanners.map((s) => s.name)));
    expect(new Set(h.keys())).toEqual(scannerNames);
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
  it("ranks completed full inputs and compares scan times within Nyx's run", () => {
    const base = index.runs.find((r) => r.channel === "stable" && !r.dataset.first_party && r.scanners.some((s) => s.id === "nyx"))!;
    const source = base.scanners.find((s) => s.id === "nyx")!;
    const nyx = {
      ...source, status: "ok" as const, scan_seconds_median: 2,
      metrics: { ...source.metrics, cases: base.dataset.case_count, errors: 0, skipped: 0, f1: 0.8, recall: 0.8 },
    };
    const other = { ...nyx, id: "other", name: "Other", scan_seconds_median: 6, metrics: { ...nyx.metrics, f1: 0.7, recall: 0.7 } };
    const narrow = { ...other, id: "narrow", coverage: undefined, metrics: { ...other.metrics, f1: 1, recall: 1, cases: nyx.metrics.cases - 1, skipped: 1 } };
    const failed = { ...other, id: "partial", status: "partial" as const, metrics: { ...other.metrics, f1: 1, recall: 1 } };
    const stable = { ...base, scanners: [nyx, narrow, failed, other] };
    const nightly = { ...base, run_id: base.run_id.replace("stable", "nightly"), channel: "nightly" as const,
      scanners: [{ ...nyx, scan_seconds_median: 1 }, { ...other, scan_seconds_median: 4 }] };
    const build = (n = nightly) => ({ ...index, runs: [n, stable] });
    const d = standing(build()).datasets[0]!;
    expect([d.rank, d.field, d.best?.id, d.speedup]).toEqual([1, 2, "other", 4]);
    expect(standing(build({ ...nightly, scanners: [nightly.scanners[0]!] })).speedup).toBeNull();
    const differentCases = build({ ...nightly, dataset: { ...nightly.dataset, commit: "a".repeat(40) } });
    const board = boards(differentCases)[0]!;
    expect(comparableRow(board.rows.find((row) => row.nightly)!, board)).toBe(false);
    expect(standing(differentCases).datasets[0]!.nyx.nyx).toBe("stable");
  });
  it("refuses run ids that could escape the data directory", () => {
    expect(() => loadRun("../../etc")).toThrow();
  });
});
