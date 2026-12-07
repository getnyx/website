import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { benchmarkCases, benchmarkIndex, benchmarkRun, metrics } from "../src";

const DATA = path.resolve(__dirname, "../../../data/benchmarks");
const index = JSON.parse(fs.readFileSync(path.join(DATA, "index.json"), "utf8"));

describe("published benchmark data", () => {
  it("index parses", () => {
    expect(benchmarkIndex.parse(index).runs.length).toBeGreaterThan(0);
  });
  for (const r of index.runs as { run_id: string }[]) {
    it(`run ${r.run_id} and its cases parse`, () => {
      const run = benchmarkRun.parse(JSON.parse(fs.readFileSync(path.join(DATA, "runs", r.run_id, "run.json"), "utf8")));
      const cases = benchmarkCases.parse(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(DATA, "runs", r.run_id, "cases.json.gz"))).toString("utf8")));
      expect(cases.cases.length).toBe(run.dataset.case_count);
      for (const s of run.scanners) {
        const tp = cases.cases.filter((c) => c.results[s.id]?.[0] === "TP").length;
        expect(tp).toBe(s.metrics.overall.tp);
      }
    });
  }
});

describe("metric invariants", () => {
  const ok = { tp: 1, fp: 1, tn: 1, fn: 1, errors: 0, cases: 4, precision: 0.5, recall: 0.5, f1: 0.5, fpr: 0.5, youden_j: 0 };
  it("accepts consistent metrics", () => {
    expect(metrics.safeParse(ok).success).toBe(true);
  });
  it("rejects counts that do not add up", () => {
    expect(metrics.safeParse({ ...ok, cases: 5 }).success).toBe(false);
  });
  it("rejects a zero where a rate is undefined", () => {
    expect(metrics.safeParse({ ...ok, tp: 0, fp: 0, cases: 2, precision: 0 }).success).toBe(false);
  });
  it("rejects null where a rate is defined", () => {
    expect(metrics.safeParse({ ...ok, recall: null }).success).toBe(false);
  });
});
