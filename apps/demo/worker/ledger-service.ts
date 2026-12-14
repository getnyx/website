// Display data from the published Nyx 0.9.0 ledger-service example.
// Keep this as a single, read-only snapshot. The overview, findings, triage
// and scan summary use the same entries as any stored report.
export const SAMPLE = "ledger-service";
export const sampleMeta = { nyx_version: "0.9.0", scan_root: "/ledger-service", omitted: {} };
const id = "c411d36f-8120-4b03-9220-39fab18dc11a";
const started = "2026-12-01T13:14:42";
const root = sampleMeta.scan_root;

const records = [
  ["storage.ts", 7, "TypeScript", "HIGH", "taint-unsanitised-flow (source 6:5)", "Request body path reaches readFile", "investigating"],
  ["storage.ts", 8, "TypeScript", "HIGH", "taint-unsanitised-flow (source 6:5)", "Request body path reaches res.send", "open"],
  ["network/httpClient.ts", 4, "TypeScript", "HIGH", "taint-unsanitised-flow", "Request query url reaches fetch", "open"],
  ["storage.ts", 7, "TypeScript", "HIGH", "state-unauthed-access", "No authentication check recorded before readFile", "open"],
  ["file_events.go", 15, "Go", "HIGH", "state-use-after-close", "Variable f used after close", "open"],
  ["file_events.go", 8, "Go", "MEDIUM", "state-double-close", "Variable f closed twice", "investigating"],
  ["file_reader.c", 5, "C", "LOW", "state-resource-leak-possible", "Resource f may not be closed on all paths", "open"],
] as const;

// Only the first detail was recorded in the published example.
const source = { path: "storage.ts", kind: "source", line: 6, col: 5, snippet: "const path = req.body.path;" };
const sink = { path: "storage.ts", kind: "sink", line: 7, col: 24, snippet: "const data = await readFile(path);" };
const detail = {
  source, sink,
  flow_steps: [source, sink].map(({ path, ...span }, i) => ({ ...span, file: path, step: i + 1 })),
  guards: [], sanitizers: [], notes: [], confidence_limiters: [],
};
const findings = records.map(([path, line, language, severity, rule_id, message, status], index) => ({
  target_id: SAMPLE, scan_id: id, scan_root: root, scan_started_at: started,
  index, fingerprint: `${SAMPLE}-${index}`, path, line, col: index === 0 ? sink.col : 1,
  language, severity, rule_id, message, status, triage_state: status,
  category: rule_id.startsWith("taint-") ? "Tainted Flow" : "Resource Lifecycle",
  confidence: severity === "LOW" ? "Low" : "High",
  labels: [], related_findings: [], suppressed: false, path_validated: false,
  evidence: index === 0 ? detail : undefined,
}));
const scan = {
  id, scan_root: root, status: "completed", started_at: started, finished_at: started,
  duration_secs: 0.05, finding_count: findings.length, files_scanned: 7, engine_version: sampleMeta.nyx_version,
  languages: ["python", "typescript", "go", "c"],
  timing: { walk_ms: 3, pass1_ms: 11, call_graph_ms: 0, pass2_ms: 17, post_process_ms: 0 },
};
const distinct = <K extends keyof typeof findings[number]>(field: K) => [...new Set(findings.map(f => f[field]))];
const levels = (group: typeof findings) => ({
  high: group.filter(f => f.severity === "HIGH").length,
  medium: group.filter(f => f.severity === "MEDIUM").length,
  low: group.filter(f => f.severity === "LOW").length,
});
const categories = distinct("category").map(label => ({
  label, count: findings.filter(f => f.category === label).length,
})).sort((a, b) => b.count - a.count);
const overview = {
  state: "ready", total_findings: findings.length, latest_scan_id: id, latest_scan_at: started,
  latest_scan_duration_secs: scan.duration_secs, recent_scans: [scan],
  top_rules: [], top_directories: [], noisy_rules: [], insights: [],
  health: { score: 68, grade: "D", components: [
    { label: "Finding density", score: 77, adjustment: -23 },
    { label: "High-severity limit", score: 68, adjustment: -9 },
  ] },
  language_health: distinct("language").map(language => {
    const group = findings.filter(f => f.language === language);
    return { language, findings: group.length, ...levels(group) };
  }),
  issue_categories: categories,
  owasp_buckets: [
    { code: "A04", label: "Insecure Design", count: 4 },
    { code: "A03", label: "Injection", count: 3 },
  ],
  weighted_top_files: [["storage.ts", 30], ["file_events.go", 13], ["network/httpClient.ts", 10]].map(([name, score]) => {
    const group = findings.filter(f => f.path === name);
    return { name, score, total: group.length, ...levels(group) };
  }),
  confidence_distribution: { high: 6, medium: 0, low: 1, none: 0 },
};
const reviewed = findings.filter(f => f.status === "investigating");
const entries = new Map<string, unknown>([
  ["health", { status: "ok", version: sampleMeta.nyx_version, scan_root: root }],
  ["targets", [{ id: SAMPLE, name: SAMPLE, path: root, active: true, exists: true, last_seen_at: started, last_scan_at: started }]],
  ["overview", overview],
  ["scans", [scan]],
  [`scans/${id}`, scan],
  [`scans/${id}/findings:all`, { findings }],
  ["findings:all", { findings }],
  ["findings/filters", {
    severities: distinct("severity"), categories: distinct("category"), languages: distinct("language"),
    confidences: distinct("confidence"), statuses: distinct("status"), rules: distinct("rule_id"), verification_statuses: ["Unverified"],
  }],
  ["triage/suppress", { rules: [] }],
  ["triage/sync-status", { sync_enabled: false, file_exists: false, file_path: "", decisions: reviewed.length, suppression_rules: 0 }],
  ["triage/audit", { entries: [], total: 0, page: 1, per_page: 100 }],
]);
for (const finding of findings) {
  const path = `findings/${finding.index}`;
  const scoped = `targets/${SAMPLE}/scans/${id}/${path}`;
  entries.set(path, finding);
  entries.set(scoped, finding);
  entries.set(scoped + "/history", [
    ...(finding.index === 0 ? [
      { scan_id: "First", started_at: null, status: "seen", match_count: 1, finding_index: null },
      { scan_id: "Previous", started_at: null, status: "absent", match_count: 0, finding_index: null },
    ] : []),
    { scan_id: id, started_at: started, status: "seen", match_count: 1, finding_index: finding.index },
  ]);
}
export const sampleEntries: ReadonlyMap<string, unknown> = entries;
