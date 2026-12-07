/**
 * What each family of Nyx rule ids means, in plain words, with a link to the
 * matching page of the Nyx documentation. Summarised from the Nyx docs.
 */
export type RuleFamily = { family: string; summary: string; doc: string };

const FAMILIES: { test: (rule: string) => boolean; info: RuleFamily }[] = [
  {
    test: (r) => r.startsWith("taint-") || r.endsWith(".taint"),
    info: {
      family: "Taint analysis",
      summary: "Untrusted data was followed from where it enters the program (the source) through assignments and calls to a dangerous use (the sink), without a matching sanitizer on the way. The flow below shows each step Nyx recorded.",
      doc: "/docs/nyx/detectors/taint",
    },
  },
  {
    test: (r) => r.startsWith("cfg-"),
    info: {
      family: "Control-flow structure",
      summary: "A check on the function's control-flow graph: for example a sensitive call that no guard or validator protects, a resource not released on every path, or an error path that falls through to dangerous code.",
      doc: "/docs/nyx/detectors/cfg",
    },
  },
  {
    test: (r) => r.startsWith("state-"),
    info: {
      family: "Resource and auth state",
      summary: "Nyx tracks the lifecycle of resources and authentication through a function: use after close, double close, leaks, and privileged operations reached without authentication.",
      doc: "/docs/nyx/detectors/state",
    },
  },
  {
    test: (r) => /^[a-z]+\.auth\./.test(r),
    info: {
      family: "Authorization",
      summary: "A request handler reaches an operation on a scoped resource without a recognised ownership, membership or role check. These structural findings point at code to review and usually carry low confidence.",
      doc: "/docs/nyx/auth",
    },
  },
  {
    test: (r) => /^[a-z]+\.[a-z_]+\.[a-z0-9_]+$/.test(r),
    info: {
      family: "AST pattern",
      summary: "A syntax pattern that matches a dangerous construct, such as eval or a hard-coded secret. There is no data-flow behind it: a match means the construct is present, not that it is exploitable.",
      doc: "/docs/nyx/detectors/patterns",
    },
  },
];

/** Rule ids in scan output can carry a suffix such as "(source 5:11)". */
export const baseRule = (rule: string) => rule.replace(/\s*\(.*\)\s*$/, "");

export function ruleFamily(rule: string): RuleFamily | null {
  const r = baseRule(rule);
  return FAMILIES.find((f) => f.test(r))?.info ?? null;
}

/** Nyx's symbolic check reports whether the modelled path to the sink is feasible. */
export function verdictLabel(v: string): string {
  if (v === "confirmed") return "Symbolic check: the modelled path is feasible";
  if (v === "inconclusive") return "Symbolic check: inconclusive";
  return `Symbolic check: ${v.replace(/_/g, " ")}`;
}

export const sourceKindLabel = (k: string) => (k === "unknown" ? "unclassified source" : k.replace(/_/g, " "));
