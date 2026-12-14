/**
 * Every scored case in a run, with each scanner's outcome and the rules that fired.
 * Loads the run's cases.json on demand; filters live in the URL hash for sharing.
 */
import { useEffect, useMemo, useState } from "react";
import { filterCases, parseCases, OUTCOME_LABEL, type BenchmarkCases, type CaseFilter } from "@getnyx/benchmark-client";

type Props = { runId: string; casesUrl: string; scanners: { id: string; name: string }[] };
type Outcome = "TP" | "FP" | "TN" | "FN" | "ERROR" | "SKIP";
const OUTCOMES: Outcome[] = ["TP", "FN", "FP", "TN", "ERROR", "SKIP"];
const PAGE = 50;

function fromHash(): CaseFilter & { page?: number } {
  if (typeof window === "undefined" || !window.location.hash.startsWith("#cases?")) return {};
  const q = new URLSearchParams(window.location.hash.slice("#cases?".length));
  const outcome = q.get("outcome");
  return {
    scanner: q.get("scanner") ?? undefined,
    outcome: OUTCOMES.includes(outcome as Outcome) ? (outcome as Outcome) : undefined,
    category: q.get("category") ?? undefined,
    language: q.get("language") ?? undefined,
    disagreement: q.get("disagreement") === "1" || undefined,
    query: q.get("q") ?? undefined,
    page: Number(q.get("page")) || undefined,
  };
}

const tone: Record<string, string> = { TP: "text-accent", TN: "text-muted", FP: "text-medium", FN: "text-high", ERROR: "text-high", SKIP: "text-muted" };

export default function CaseExplorer({ runId, casesUrl, scanners }: Props) {
  const [data, setData] = useState<BenchmarkCases | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<CaseFilter>({ scanner: scanners[0]?.id });
  const [page, setPage] = useState(1);

  useEffect(() => {
    const h = fromHash();
    if (Object.keys(h).length) {
      const { page: p, ...f } = h;
      setFilter({ scanner: scanners[0]?.id, ...f });
      if (p) setPage(p);
    }
    let alive = true;
    fetch(casesUrl)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        // A gzipped case list is served as a plain .gz file, so unpack it here.
        if (!casesUrl.endsWith(".gz") || !r.body) return r.json();
        return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).json();
      })
      .then((j) => {
        const parsed = parseCases(j);
        if (parsed.run_id !== runId) throw new Error("case file belongs to another run");
        if (alive) setData(parsed);
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "could not load"));
    return () => {
      alive = false;
    };
  }, [casesUrl, runId, scanners]);

  const set = (patch: Partial<CaseFilter>) => {
    const next = { ...filter, ...patch };
    setFilter(next);
    setPage(1);
    const q = new URLSearchParams();
    if (next.scanner) q.set("scanner", next.scanner);
    if (next.outcome) q.set("outcome", next.outcome);
    if (next.category) q.set("category", next.category);
    if (next.language) q.set("language", next.language);
    if (next.disagreement) q.set("disagreement", "1");
    if (next.query) q.set("q", next.query);
    window.history.replaceState(null, "", `#cases?${q.toString()}`);
  };

  const facets = useMemo(() => {
    const cats = new Set<string>();
    const langs = new Set<string>();
    for (const c of data?.cases ?? []) {
      cats.add(c.category ?? "safe-control");
      langs.add(c.language);
    }
    return { categories: [...cats].sort(), languages: [...langs].sort() };
  }, [data]);

  const rows = useMemo(() => (data ? filterCases(data.cases, filter) : []), [data, filter]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const current = Math.min(page, pages);
  const slice = rows.slice((current - 1) * PAGE, current * PAGE);
  const ids = data?.scanners ?? scanners.map((s) => s.id);
  const nameOf = (id: string) => scanners.find((s) => s.id === id)?.name ?? id;

  return (
    <div>
      <form className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 [&_select]:min-h-11" onSubmit={(e) => e.preventDefault()} aria-label="Case filters">
        <label className="nx-field min-w-0">
          <span className="nx-label">Scanner</span>
          <select className="nx-select min-w-0" value={filter.scanner ?? ""} onChange={(e) => set({ scanner: e.target.value || undefined })}>
            {scanners.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="nx-field min-w-0">
          <span className="nx-label">Outcome</span>
          <select className="nx-select min-w-0" value={filter.outcome ?? ""} onChange={(e) => set({ outcome: (e.target.value || undefined) as Outcome | undefined })} aria-label="Outcome">
            <option value="">Any outcome</option>
            {OUTCOMES.map((o) => (
              <option key={o} value={o}>
                {OUTCOME_LABEL[o]}
              </option>
            ))}
          </select>
        </label>
        <label className="nx-field min-w-0">
          <span className="nx-label">Weakness class</span>
          <select className="nx-select min-w-0" value={filter.category ?? ""} onChange={(e) => set({ category: e.target.value || undefined })}>
            <option value="">All classes</option>
            {facets.categories.map((c) => (
              <option key={c} value={c}>
                {c.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </label>
        <label className="nx-field min-w-0">
          <span className="nx-label">Language</span>
          <select className="nx-select min-w-0" value={filter.language ?? ""} onChange={(e) => set({ language: e.target.value || undefined })}>
            <option value="">All languages</option>
            {facets.languages.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="nx-field min-w-0">
          <span className="nx-label">Search ID or path</span>
          <input className="nx-input min-h-11 min-w-0" type="search" value={filter.query ?? ""} onChange={(e) => set({ query: e.target.value || undefined })} />
        </label>
        <label className="flex min-h-11 items-center gap-2 self-end text-sm">
          <input className="size-4 shrink-0 accent-accent" type="checkbox" checked={!!filter.disagreement} onChange={(e) => set({ disagreement: e.target.checked || undefined })} />
          Only cases where scanners disagree
        </label>
      </form>

      <p className="nx-hint mb-3" aria-live="polite">
        {error
          ? <>The case list could not be loaded ({error}). <a className="nx-link" href={casesUrl} download>Download the cases</a></>
          : !data
            ? "Loading cases…"
            : `${rows.length.toLocaleString("en-US")} of ${data.cases.length.toLocaleString("en-US")} cases match.`}
      </p>

      {data && rows.length > 0 && (
        <>
          <div className="nx-table-wrap">
            <table className="nx-table">
              <caption className="sr-only">Cases matching the filters, page {current} of {pages}</caption>
              <thead>
                <tr>
                  <th scope="col">Case</th>
                  <th scope="col">Class</th>
                  <th scope="col">Expected</th>
                  {ids.map((id) => (
                    <th key={id} scope="col">
                      {nameOf(id)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {slice.map((c) => (
                  <tr key={c.id}>
                    <th scope="row" className="max-w-xs">
                      <span className="font-mono text-xs">{c.id}</span>
                      <span className="text-muted block truncate font-mono text-xs" title={c.path}>
                        {c.path}
                      </span>
                    </th>
                    <td className="text-sm">
                      {(c.category ?? "safe control").replace(/_/g, " ")}
                      {c.cwe !== null && <span className="text-muted block text-xs">CWE-{c.cwe}</span>}
                    </td>
                    <td className="text-sm">{c.vulnerable ? "Vulnerable" : "Safe"}</td>
                    {ids.map((id) => {
                      const r = c.results[id];
                      if (!r) return <td key={id}>n/a</td>;
                      const [outcome, fileOutcome, rules] = r;
                      if (outcome === "SKIP")
                        return (
                          <td key={id} className="text-sm text-muted" title={OUTCOME_LABEL.SKIP}>
                            not covered
                          </td>
                        );
                      return (
                        <td key={id} className="text-sm">
                          <span className={`font-semibold ${tone[outcome] ?? ""}`} title={OUTCOME_LABEL[outcome]}>
                            {outcome}
                          </span>
                          {fileOutcome !== outcome && (
                            <span className="text-muted ml-1 text-xs" title="Outcome when any security finding on the file counts">
                              (file: {fileOutcome})
                            </span>
                          )}
                          {rules.length > 0 && (
                            <details className="mt-1">
                              <summary className="text-muted cursor-pointer text-xs">{rules.length === 1 ? "1 rule" : `${rules.length} rules`}</summary>
                              <ul className="mt-1 font-mono text-xs break-all">
                                {rules.map((rule, i) => (
                                  <li key={i}>{rule}</li>
                                ))}
                              </ul>
                            </details>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <nav className="mt-4 flex flex-wrap items-center gap-3 text-sm" aria-label="Case pages">
              <button type="button" className="nx-btn nx-btn-secondary nx-btn-sm" disabled={current <= 1} onClick={() => setPage(current - 1)}>
                Previous
              </button>
              <span>
                Page {current} of {pages}
              </span>
              <button type="button" className="nx-btn nx-btn-secondary nx-btn-sm" disabled={current >= pages} onClick={() => setPage(current + 1)}>
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
