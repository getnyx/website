/**
 * Interactive leaderboard. Server-rendered with the default selection, so the
 * tables are in the HTML; the selection is mirrored in the URL for permalinks.
 */
import { useEffect, useMemo, useState } from "react";
import { latestPerDataset, rank, METRICS, type BenchmarkIndex, type Channel, type MetricKey } from "@getnyx/benchmark-client";
import { fmtRate, fmtSeconds, fmtBytes, fmtInt, fmtDate } from "@getnyx/ui/react";

type Props = { index: BenchmarkIndex };

const CHANNELS: { id: Channel; label: string }[] = [
  { id: "stable", label: "Stable releases" },
  { id: "nightly", label: "Nightly builds" },
];

function readQuery(): { channel?: Channel; dataset?: string; metric?: MetricKey } {
  if (typeof window === "undefined") return {};
  const q = new URLSearchParams(window.location.search);
  const channel = q.get("channel");
  const metric = q.get("metric");
  return {
    channel: channel === "stable" || channel === "nightly" ? channel : undefined,
    dataset: q.get("dataset") ?? undefined,
    metric: METRICS.some((m) => m.key === metric) ? (metric as MetricKey) : undefined,
  };
}

export default function Leaderboard({ index }: Props) {
  const [channel, setChannel] = useState<Channel>("stable");
  const [dataset, setDataset] = useState<string>("all");
  const [metric, setMetric] = useState<MetricKey>("f1");

  useEffect(() => {
    const q = readQuery();
    if (q.channel) setChannel(q.channel);
    if (q.dataset) setDataset(q.dataset);
    if (q.metric) setMetric(q.metric);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const q = new URLSearchParams();
    if (channel !== "stable") q.set("channel", channel);
    if (dataset !== "all") q.set("dataset", dataset);
    if (metric !== "f1") q.set("metric", metric);
    const s = q.toString();
    window.history.replaceState(null, "", s ? `?${s}` : window.location.pathname);
  }, [channel, dataset, metric]);

  const runs = useMemo(() => latestPerDataset(index, channel), [index, channel]);
  const shown = dataset === "all" ? runs : runs.filter((r) => r.dataset.id === dataset);
  const meta = METRICS.find((m) => m.key === metric)!;
  const datasetOptions = runs.map((r) => ({ id: r.dataset.id, title: r.dataset.title, first_party: r.dataset.first_party }));

  return (
    <div>
      <form className="nx-panel mb-6 grid gap-4 p-4 sm:grid-cols-3" onSubmit={(e) => e.preventDefault()} aria-label="Leaderboard filters">
        <fieldset>
          <legend className="nx-label">Channel</legend>
          <div className="flex flex-wrap gap-2" role="radiogroup">
            {CHANNELS.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm">
                <input type="radio" name="channel" value={c.id} checked={channel === c.id} onChange={() => setChannel(c.id)} />
                {c.label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="text-sm">
          <span className="nx-label">Dataset</span>
          <select className="nx-field w-full" value={dataset} onChange={(e) => setDataset(e.target.value)}>
            <option value="all">All datasets</option>
            {datasetOptions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
                {d.first_party ? " (first-party)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="nx-label">Rank by</span>
          <select className="nx-field w-full" value={metric} onChange={(e) => setMetric(e.target.value as MetricKey)}>
            {METRICS.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label} ({m.better} is better)
              </option>
            ))}
          </select>
        </label>
      </form>

      <p className="nx-hint mb-6" aria-live="polite">
        {meta.description} {shown.length === 0 ? "" : `Showing the newest ${channel} run for ${shown.length === 1 ? "one dataset" : `${shown.length} datasets`}.`}
      </p>

      {shown.length === 0 && (
        <div className="nx-panel p-6">
          <p className="font-semibold">No {channel} runs have been published yet.</p>
          <p className="text-muted mt-1 text-sm">
            {channel === "nightly"
              ? "Nightly runs start once the scheduled workflow in getnyx/benchmarks is switched on. Until then only stable releases are measured."
              : "Runs appear here after the benchmark workflow publishes them."}
          </p>
        </div>
      )}

      <div className="grid gap-10">
        {shown.map((r) => {
          const rows = rank(r.scanners.map((s) => ({ ...s, metrics: s.metrics })), metric);
          return (
            <section key={r.run_id} aria-labelledby={`lb-${r.dataset.id}`}>
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h3 id={`lb-${r.dataset.id}`} className="text-xl font-semibold">
                  <a className="nx-link" href={`/datasets/${r.dataset.id}`}>
                    {r.dataset.title}
                  </a>
                  {r.dataset.first_party && <span className="nx-badge ml-2 align-middle">first-party</span>}
                </h3>
                <p className="text-muted text-sm">
                  {fmtInt(r.dataset.case_count)} cases · {fmtDate(r.created_at)} ·{" "}
                  <a className="nx-link" href={`/runs/${r.run_id}`}>
                    Full run
                  </a>
                </p>
              </div>
              {r.label && <p className="nx-hint mb-2">{r.label}</p>}
              <div className="nx-table-wrap">
                <table className="nx-table">
                  <caption className="sr-only">
                    {r.dataset.title}, ranked by {meta.label}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">Scanner</th>
                      {METRICS.filter((m) => m.key !== "youden_j").map((m) => (
                        <th key={m.key} scope="col" className="num" aria-sort={m.key === metric ? (m.better === "higher" ? "descending" : "ascending") : undefined}>
                          {m.label}
                        </th>
                      ))}
                      <th scope="col" className="num">TP / FP / TN / FN</th>
                      <th scope="col" className="num">Median scan</th>
                      <th scope="col" className="num">Peak memory</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((s, i) => (
                      <tr key={s.id}>
                        <td className="num">{i + 1}</td>
                        <th scope="row">
                          {s.name} <span className="text-muted font-normal">{s.version}</span>
                          {s.status !== "ok" && <span className="nx-badge ml-2">{s.status}</span>}
                        </th>
                        {METRICS.filter((m) => m.key !== "youden_j").map((m) => (
                          <td key={m.key} className={`num${m.key === metric ? " font-semibold" : ""}`}>
                            {fmtRate(s.metrics[m.key])}
                          </td>
                        ))}
                        <td className="num">
                          {fmtInt(s.metrics.tp)} / {fmtInt(s.metrics.fp)} / {fmtInt(s.metrics.tn)} / {fmtInt(s.metrics.fn)}
                        </td>
                        <td className="num">{fmtSeconds(s.scan_seconds_median)}</td>
                        <td className="num">{fmtBytes(s.peak_rss_bytes)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
