import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { demoResult } from "@getnyx/schemas";
import { applyFilters, DEFAULT_FILTERS, facets, sourceUrl, triageExport } from "../src/lib/findings";
import { baseRule, ruleFamily } from "../src/lib/rules";
import { toSarif } from "../src/lib/sarif";

const juice = demoResult.parse(JSON.parse(readFileSync(new URL("../../../data/demo/juice-shop.json", import.meta.url), "utf8")));

describe("rules", () => {
  it("strips the source suffix and maps every rule in the preloaded results to a family", () => {
    expect(baseRule("taint-unsanitised-flow (source 5:11)")).toBe("taint-unsanitised-flow");
    for (const f of juice.findings) expect(ruleFamily(f.rule), f.rule).not.toBeNull();
    expect(ruleFamily("js.auth.missing_ownership_check")?.family).toBe("Authorization");
    expect(ruleFamily("ts.crypto.math_random")?.family).toBe("AST pattern");
  });
});

describe("filters", () => {
  it("filters by severity, rule and triage, and sorts by rank", () => {
    const high = applyFilters(juice.findings, { ...DEFAULT_FILTERS, severities: ["High"] }, {});
    expect(high.length).toBe(juice.summary.by_severity.High);
    const rank = high.map((f) => f.rank_score ?? -Infinity);
    expect([...rank].sort((a, b) => b - a)).toEqual(rank);
    const rule = applyFilters(juice.findings, { ...DEFAULT_FILTERS, rule: "taint-open-redirect" }, {});
    expect(rule.length).toBe(juice.summary.by_rule["taint-open-redirect"]);
    const id = juice.findings[0]!.id;
    const fp = applyFilters(juice.findings, { ...DEFAULT_FILTERS, triage: "false_positive" }, { [id]: { status: "false_positive", note: "" } });
    expect(fp.map((f) => f.id)).toEqual([id]);
    expect(facets(juice).rules.reduce((n, [, c]) => n + c, 0)).toBe(juice.findings.length);
  });
});

describe("links and exports", () => {
  it("links to the scanned commit, never to a branch", () => {
    const u = sourceUrl(juice, "routes/a b.ts", 7);
    expect(u).toBe(`https://github.com/juice-shop/juice-shop/blob/${juice.target.commit}/routes/a%20b.ts#L7`);
  });
  it("exports only reviewed findings", () => {
    const id = juice.findings[1]!.id;
    const out = triageExport(juice, { [id]: { status: "confirmed", note: "real" }, [juice.findings[2]!.id]: { status: "unreviewed", note: "" } });
    expect(out.decisions).toHaveLength(1);
    expect(out.decisions[0]).toMatchObject({ id, status: "confirmed", note: "real" });
  });
  it("converts to SARIF 2.1.0 with one result per finding and code flows, labelled as converted", () => {
    const s = toSarif(juice);
    expect(s.version).toBe("2.1.0");
    expect(s.runs[0]!.results).toHaveLength(juice.findings.length);
    expect(s.runs[0]!.properties.note).toMatch(/not Nyx's own SARIF/);
    const withFlow = juice.findings.findIndex((f) => f.flow.length > 1);
    expect(s.runs[0]!.results[withFlow]!).toHaveProperty("codeFlows");
    const nyxSarif = JSON.parse(readFileSync(new URL("../../../data/demo/juice-shop.sarif", import.meta.url), "utf8"));
    expect(nyxSarif.runs[0].results.length).toBe(juice.sarif!.results);
  });
});
