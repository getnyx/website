import { describe, expect, it } from "vitest";
import { checkoutName, createScanRequest, demoSummary, isSafeRef, jobCallback, parseRepository } from "../src";

const JOB = "0b7e2a3c-1d4f-4a5b-9c6d-7e8f9a0b1c2d";

const summary = {
  schema_version: "2",
  nyx_version: "0.9.0",
  scan_id: "3dce0307-1111-4222-8333-444455556666",
  started_at: null,
  finished_at: null,
  duration_s: 0.6,
  files_scanned: 102,
  languages: ["javascript"],
  findings: { total: 27, high: 9, medium: 12, low: 6 },
};

describe("parseRepository", () => {
  it("accepts the ways people paste a repository", () => {
    expect(parseRepository("juice-shop/juice-shop")).toEqual({ repository: "juice-shop/juice-shop", ref: null });
    expect(parseRepository(" https://github.com/OWASP/NodeGoat ")).toEqual({ repository: "OWASP/NodeGoat", ref: null });
    expect(parseRepository("github.com/digininja/DVWA.git")).toEqual({ repository: "digininja/DVWA", ref: null });
    expect(parseRepository("git@github.com:a/b.git")).toEqual({ repository: "a/b", ref: null });
    expect(parseRepository("https://github.com/a/b/tree/release/1.2")).toEqual({ repository: "a/b", ref: "release/1.2" });
    expect(parseRepository("https://www.github.com/a/b/?tab=readme")).toEqual({ repository: "a/b", ref: null });
  });
  it("rejects anything else", () => {
    for (const bad of ["", "a", "a/b/c", "https://gitlab.com/a/b", "../x", "a/..", "-a/b", "a b/c", "a/b/tree/../../x", "x".repeat(301)]) {
      expect(parseRepository(bad), bad).toBeNull();
    }
  });
});

describe("refs and checkout names", () => {
  it("allows ordinary branch, tag and commit names only", () => {
    for (const ok of ["main", "v1.2.3", "feature/x", "4cc338c"]) expect(isSafeRef(ok), ok).toBe(true);
    for (const bad of ["", "../x", "/x", "x/", "a b", "a;b", "$(x)"]) expect(isSafeRef(bad), bad).toBe(false);
  });
  it("names the checkout after the repository", () => {
    expect(checkoutName("OWASP/NodeGoat")).toBe("NodeGoat");
    expect(checkoutName("a/.hidden")).toBe("hidden");
  });
});

describe("api contracts", () => {
  it("rejects unknown fields so clients cannot pass scanner arguments", () => {
    expect(createScanRequest.safeParse({ repository: "a/b", args: "--evil" }).success).toBe(false);
  });
  it("parses a completion callback with a summary, and a failure without one", () => {
    const github = { repository: "getnyx/benchmarks", run_id: 1, run_attempt: 1 };
    expect(jobCallback.safeParse({ kind: "demo.completed", job_id: JOB, status: "success", github, summary }).success).toBe(true);
    expect(jobCallback.safeParse({ kind: "demo.failed", job_id: JOB, status: "failure", github, summary: null }).success).toBe(true);
  });
  it("rejects a summary with negative counts", () => {
    expect(demoSummary.safeParse({ ...summary, findings: { ...summary.findings, high: -1 } }).success).toBe(false);
  });
});
