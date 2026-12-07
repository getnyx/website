import { describe, expect, it } from "vitest";
import { createScanRequest, demoResult, jobCallback, repoPath } from "../src";

const JOB = "0b7e2a3c-1d4f-4a5b-9c6d-7e8f9a0b1c2d";

export function sampleResult(over: Record<string, unknown> = {}) {
  return {
    schema_version: "1",
    origin: "github-actions",
    job_id: JOB,
    target: { id: "dvwa", title: "DVWA", repository: "digininja/DVWA", commit: "502ac150ce37c20ca6e04cab7c5ca959f315f2d0", license: "GPL-3.0", languages: ["php"] },
    scanner: { name: "nyx", version: "0.9.0", action_ref: "getnyx/nyx@x", preset: "default" },
    run: { url: "https://github.com/getnyx/benchmarks/actions/runs/123", started_at: null, finished_at: null, duration_s: 1.5 },
    summary: { total: 1, shown: 1, truncated: false, dropped_outside_root: 0, by_severity: { High: 1 }, by_rule: { r: 1 }, files_with_findings: 1, chains: 0 },
    sarif: null,
    dynamic_verification: "disabled (--no-verify)",
    findings: [
      {
        id: "a", rule: "taint-sqli", title: "t", explanation: null, severity: "High", confidence: "High", category: "Security",
        path: "app/v.php", line: 3, col: 1, rank_score: 80, source_kind: null, symbolic_verdict: null,
        flow: [{ kind: "source", path: "app/v.php", line: 3, col: 1, snippet: "x", symbol: null }],
        excerpt: { start_line: 1, lines: ["a", "b"] },
      },
    ],
    ...over,
  };
}

describe("demo result", () => {
  it("accepts a normal result", () => {
    expect(demoResult.safeParse(sampleResult()).success).toBe(true);
  });
  it("rejects absolute and traversal paths", () => {
    for (const p of ["/etc/passwd", "../x", "a/../../b", "a\\b"]) expect(repoPath.safeParse(p).success).toBe(false);
  });
  it("rejects a summary that does not match the findings", () => {
    const r = sampleResult();
    (r.summary as { shown: number }).shown = 2;
    expect(demoResult.safeParse(r).success).toBe(false);
  });
  it("requires a run url for live results", () => {
    expect(demoResult.safeParse(sampleResult({ run: { url: null, started_at: null, finished_at: null, duration_s: null } })).success).toBe(false);
  });
  it("rejects a non-GitHub run url", () => {
    expect(demoResult.safeParse(sampleResult({ run: { url: "https://evil.example/actions/runs/1", started_at: null, finished_at: null, duration_s: null } })).success).toBe(false);
  });
});

describe("api contracts", () => {
  it("rejects unknown fields so clients cannot pass scanner arguments", () => {
    expect(createScanRequest.safeParse({ target: "dvwa", args: "--evil" }).success).toBe(false);
  });
  it("rejects target ids outside the pattern", () => {
    expect(createScanRequest.safeParse({ target: "../../x" }).success).toBe(false);
  });
  it("defaults the preset", () => {
    expect(createScanRequest.parse({ target: "dvwa" }).preset).toBe("default");
  });
  it("parses a callback", () => {
    const cb = { kind: "demo.completed", job_id: JOB, status: "success", github: { repository: "getnyx/benchmarks", run_id: 1, run_attempt: 1 }, result: sampleResult() };
    expect(jobCallback.safeParse(cb).success).toBe(true);
  });
});
