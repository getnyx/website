/**
 * The demo's findings explorer. It renders either the committed preloaded result
 * for a target or a live result from the API, and always says which one it is.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { demoResult, type DemoResult, type ScanJob } from "@getnyx/schemas";
import { SeverityBadge, fmtInt } from "@getnyx/ui/react";
import { FindingDetail } from "./FindingDetail";
import { LiveScan } from "./LiveScan";
import { applyFilters, DEFAULT_FILTERS, facets, triageCounts, triageExport, TRIAGE_LABEL, type Filters, type Triage, type TriageStatus } from "../lib/findings";
import { baseRule } from "../lib/rules";
import { clearTriage, loadTriage, saveTriage } from "../lib/triage-store";
import { toSarif } from "../lib/sarif";
import { downloadJson } from "../lib/download";

type Props = {
  target: { id: string; title: string; repository: string; commit: string; license: string; description: string };
  dataUrl: string;
  sarifUrl: string;
  api: string;
  docsBase: string;
};

type Source = { kind: "preloaded" } | { kind: "live"; job: ScanJob };
const SEVERITIES = ["High", "Medium", "Low", "Info"] as const;

export default function Explorer({ target, dataUrl, sarifUrl, api, docsBase }: Props) {
  const [result, setResult] = useState<DemoResult | null>(null);
  const [preloaded, setPreloaded] = useState<DemoResult | null>(null);
  const [source, setSource] = useState<Source>({ kind: "preloaded" });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [selected, setSelected] = useState<string | null>(null);
  const [triage, setTriage] = useState<Triage>({});

  useEffect(() => {
    fetch(dataUrl)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j) => {
        const parsed = demoResult.parse(j);
        setPreloaded(parsed);
        setResult((cur) => cur ?? parsed);
        const wanted = new URLSearchParams(window.location.search).get("finding");
        setSelected((cur) => cur ?? (wanted && parsed.findings.some((f) => f.id === wanted) ? wanted : null));
      })
      .catch((e: unknown) => setLoadError(e instanceof Error ? e.message : "could not load"));
  }, [dataUrl]);

  useEffect(() => {
    if (result) setTriage(loadTriage(result));
  }, [result]);

  const visible = useMemo(() => (result ? applyFilters(result.findings, filters, triage) : []), [result, filters, triage]);
  const current = result?.findings.find((f) => f.id === selected) ?? visible[0] ?? null;
  const fx = useMemo(() => (result ? facets(result) : null), [result]);
  const counts = useMemo(() => (result ? triageCounts(result.findings, triage) : null), [result, triage]);

  const select = useCallback((id: string) => {
    setSelected(id);
    const url = new URL(window.location.href);
    url.searchParams.set("finding", id);
    window.history.replaceState(null, "", url);
    document.getElementById("finding-detail")?.focus({ preventScroll: window.matchMedia("(min-width: 1024px)").matches });
  }, []);

  const updateTriage = (id: string, t: { status: TriageStatus; note: string }) => {
    if (!result) return;
    const next = { ...triage, [id]: t };
    setTriage(next);
    saveTriage(result, next);
  };

  const onLive = (r: DemoResult, job: ScanJob) => {
    setResult(r);
    setSource({ kind: "live", job });
    setSelected(null);
  };

  if (loadError) return <p className="nx-panel p-5">The preloaded result could not be loaded ({loadError}).</p>;

  return (
    <div className="grid gap-6">
      <LiveScan api={api} target={target} onResult={onLive} />

      {!result ? (
        <p className="text-muted" aria-live="polite">
          Loading findings…
        </p>
      ) : (
        <>
          <section className="nx-panel p-5 text-sm" aria-label="About this result">
            {source.kind === "preloaded" ? (
              <p>
                <strong>Preloaded result.</strong> Unedited output of Nyx {result.scanner.version} on{" "}
                <a className="nx-link" href={`https://github.com/${target.repository}/tree/${target.commit}`} rel="noopener">
                  {target.repository} at {target.commit.slice(0, 7)}
                </a>
                , scanned on {result.run.finished_at ? new Date(result.run.finished_at).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" }) : "an earlier date"}
                {result.run.duration_s !== null && ` in ${result.run.duration_s.toFixed(0)} s`}. Dynamic verification: {result.dynamic_verification}.
              </p>
            ) : (
              <p>
                <strong>Live result.</strong> Produced by{" "}
                {result.run.url ? (
                  <a className="nx-link" href={result.run.url} rel="noopener">
                    this GitHub Actions run
                  </a>
                ) : (
                  "a GitHub Actions run"
                )}{" "}
                with Nyx {result.scanner.version}
                {source.job.source === "cached" && ", reused from an identical recent scan"}.{" "}
                {preloaded && (
                  <button
                    type="button"
                    className="nx-link"
                    onClick={() => {
                      setResult(preloaded);
                      setSource({ kind: "preloaded" });
                      setSelected(null);
                    }}
                  >
                    Back to the preloaded result
                  </button>
                )}
              </p>
            )}
            {result.summary.paths_repaired ? (
              <p className="text-muted mt-2">
                {result.summary.paths_repaired} file paths in Nyx's output carried a module prefix and were mapped back to repository files by the demo pipeline.
              </p>
            ) : null}
            {result.summary.truncated && (
              <p className="text-muted mt-2">
                Showing {fmtInt(result.summary.shown)} of {fmtInt(result.summary.total)} findings; the rest were cut to keep the demo fast.
              </p>
            )}
          </section>

          <section aria-label="Summary" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Findings" value={fmtInt(result.summary.total)} />
            <Stat label="Files with findings" value={fmtInt(result.summary.files_with_findings)} />
            <Stat label="High severity" value={fmtInt(result.summary.by_severity.High ?? 0)} />
            <Stat label="With a source-to-sink flow" value={fmtInt(result.findings.filter((f) => f.flow.length > 1).length)} />
          </section>

          <section className="flex flex-wrap gap-2 text-sm" aria-label="Downloads">
            <button type="button" className="nx-btn nx-btn-secondary nx-btn-sm" onClick={() => downloadJson(`nyx-${target.id}${source.kind === "live" ? `-${source.job.id.slice(0, 8)}` : ""}.json`, result)}>
              Download JSON
            </button>
            {source.kind === "preloaded" ? (
              <a className="nx-btn nx-btn-secondary nx-btn-sm" href={sarifUrl} download={`nyx-${target.id}.sarif`}>
                Download SARIF (Nyx output)
              </a>
            ) : (
              <button type="button" className="nx-btn nx-btn-secondary nx-btn-sm" onClick={() => downloadJson(`nyx-${target.id}-${source.job.id.slice(0, 8)}.sarif`, toSarif(result))} title="Converted from the demo result, not Nyx's own SARIF file">
                Download SARIF (converted)
              </button>
            )}
            <button type="button" className="nx-btn nx-btn-ghost nx-btn-sm" onClick={() => downloadJson(`nyx-${target.id}-triage.json`, triageExport(result, triage))} disabled={!counts || counts.unreviewed === result.findings.length}>
              Download my triage
            </button>
            <button
              type="button"
              className="nx-btn nx-btn-ghost nx-btn-sm"
              onClick={() => {
                clearTriage(result);
                setTriage({});
              }}
              disabled={Object.keys(triage).length === 0}
            >
              Clear triage
            </button>
          </section>

          <form className="nx-panel grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => e.preventDefault()} aria-label="Filter findings">
            <fieldset>
              <legend className="nx-label">Severity</legend>
              <div className="flex flex-wrap gap-3">
                {SEVERITIES.filter((s) => (result.summary.by_severity[s] ?? 0) > 0).map((s) => (
                  <label key={s} className="flex items-center gap-1.5 text-sm">
                    <input
                      type="checkbox"
                      checked={filters.severities.includes(s)}
                      onChange={(e) => setFilters({ ...filters, severities: e.target.checked ? [...filters.severities, s] : filters.severities.filter((x) => x !== s) })}
                    />
                    {s} ({result.summary.by_severity[s]})
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="text-sm">
              <span className="nx-label">Rule</span>
              <select className="nx-field w-full" value={filters.rule} onChange={(e) => setFilters({ ...filters, rule: e.target.value })}>
                <option value="">All rules</option>
                {fx!.rules.map(([r, n]) => (
                  <option key={r} value={r}>
                    {r} ({n})
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="nx-label">Confidence</span>
              <select className="nx-field w-full" value={filters.confidence} onChange={(e) => setFilters({ ...filters, confidence: e.target.value })}>
                <option value="">Any</option>
                {["High", "Medium", "Low", "none"].filter((c) => fx!.confidences.some(([k]) => k === c)).map((c) => (
                  <option key={c} value={c}>
                    {c === "none" ? "Not reported" : c}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="nx-label">Search path or title</span>
              <input className="nx-field w-full" type="search" value={filters.path} onChange={(e) => setFilters({ ...filters, path: e.target.value })} />
            </label>
            <label className="text-sm">
              <span className="nx-label">Triage status</span>
              <select className="nx-field w-full" value={filters.triage} onChange={(e) => setFilters({ ...filters, triage: e.target.value as TriageStatus | "" })}>
                <option value="">Any</option>
                {(Object.keys(TRIAGE_LABEL) as TriageStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {TRIAGE_LABEL[s]} ({counts?.[s] ?? 0})
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="nx-label">Sort by</span>
              <select className="nx-field w-full" value={filters.sort} onChange={(e) => setFilters({ ...filters, sort: e.target.value as Filters["sort"] })}>
                <option value="rank">Nyx ranking</option>
                <option value="severity">Severity</option>
                <option value="path">File</option>
              </select>
            </label>
            <label className="flex items-center gap-2 self-end text-sm">
              <input type="checkbox" checked={filters.flowOnly} onChange={(e) => setFilters({ ...filters, flowOnly: e.target.checked })} />
              Only findings with a flow
            </label>
            <div className="self-end">
              <button type="button" className="nx-btn nx-btn-ghost nx-btn-sm" onClick={() => setFilters(DEFAULT_FILTERS)}>
                Reset filters
              </button>
            </div>
          </form>

          <p className="text-muted text-sm" aria-live="polite">
            {visible.length === result.findings.length ? `${fmtInt(visible.length)} findings` : `${fmtInt(visible.length)} of ${fmtInt(result.findings.length)} findings match`}
          </p>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <ul className="nx-panel max-h-[70vh] divide-y divide-[var(--nx-line)] overflow-y-auto" aria-label="Findings">
              {visible.map((f) => {
                const t = triage[f.id]?.status;
                return (
                  <li key={f.id}>
                    <button
                      type="button"
                      onClick={() => select(f.id)}
                      aria-current={current?.id === f.id ? "true" : undefined}
                      className={`block w-full px-4 py-3 text-left hover:bg-surface-2 ${current?.id === f.id ? "bg-surface-2" : ""}`}
                    >
                      <span className="flex items-center gap-2">
                        <SeverityBadge severity={f.severity} />
                        <code className="text-muted truncate text-xs">{baseRule(f.rule)}</code>
                        {t && t !== "unreviewed" && <span className="nx-badge ml-auto">{TRIAGE_LABEL[t]}</span>}
                      </span>
                      <span className="mt-1 block truncate text-sm">{f.title ?? baseRule(f.rule)}</span>
                      <span className="text-muted block truncate font-mono text-xs">
                        {f.path}
                        {f.line !== null && `:${f.line}`}
                      </span>
                    </button>
                  </li>
                );
              })}
              {visible.length === 0 && <li className="text-muted p-4 text-sm">No findings match these filters.</li>}
            </ul>
            <div id="finding-detail" tabIndex={-1} className="min-w-0 outline-none">
              {current ? (
                <FindingDetail
                  key={current.id}
                  result={result}
                  finding={current}
                  docsBase={docsBase}
                  triage={triage[current.id] ?? { status: "unreviewed", note: "" }}
                  onTriage={(t) => updateTriage(current.id, t)}
                />
              ) : (
                <p className="text-muted">Pick a finding to see its code, flow and rule.</p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="nx-panel p-4">
      <p className="text-2xl font-semibold">{value}</p>
      <p className="text-muted text-sm">{label}</p>
    </div>
  );
}
