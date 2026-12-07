/**
 * SARIF 2.1.0 built from a demo result. Preloaded results ship Nyx's own SARIF
 * file; this is used only for live results, and says so in the document.
 */
import type { DemoResult } from "@getnyx/schemas";
import { baseRule } from "./rules";

const LEVEL: Record<string, "error" | "warning" | "note"> = { High: "error", Medium: "warning", Low: "note", Info: "note" };

export function toSarif(result: DemoResult) {
  const rules = [...new Set(result.findings.map((f) => baseRule(f.rule)))].sort();
  return {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: "nyx",
            version: result.scanner.version ?? undefined,
            informationUri: "https://github.com/getnyx/nyx",
            rules: rules.map((id) => ({ id })),
          },
        },
        properties: {
          generatedBy: "demo.getnyx.io",
          note: "Converted from the demo's normalised result, not Nyx's own SARIF output. Severity, location, message and code flow are preserved; other Nyx fields are not.",
          origin: result.origin,
          jobId: result.job_id,
          runUrl: result.run.url,
        },
        versionControlProvenance: [{ repositoryUri: `https://github.com/${result.target.repository}`, revisionId: result.target.commit }],
        results: result.findings.map((f) => ({
          ruleId: baseRule(f.rule),
          level: LEVEL[f.severity] ?? "warning",
          message: { text: f.explanation ?? f.title ?? f.rule },
          locations: [
            {
              physicalLocation: {
                artifactLocation: { uri: f.path },
                ...(f.line ? { region: { startLine: f.line, ...(f.col ? { startColumn: f.col } : {}) } } : {}),
              },
            },
          ],
          partialFingerprints: { nyxFindingId: f.id },
          properties: { severity: f.severity, confidence: f.confidence, rankScore: f.rank_score },
          ...(f.flow.length > 1
            ? {
                codeFlows: [
                  {
                    threadFlows: [
                      {
                        locations: f.flow.map((s) => ({
                          location: {
                            physicalLocation: { artifactLocation: { uri: s.path }, ...(s.line ? { region: { startLine: s.line, ...(s.snippet ? { snippet: { text: s.snippet } } : {}) } } : {}) },
                            message: { text: `${s.kind}${s.symbol ? `: ${s.symbol}` : ""}` },
                          },
                        })),
                      },
                    ],
                  },
                ],
              }
            : {}),
        })),
      },
    ],
  };
}
