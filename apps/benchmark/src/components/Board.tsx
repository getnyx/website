/**
 * One dataset's current standings: every scanner from the newest stable run,
 * plus Nyx's newest nightly build, as ranked bars over the full table.
 */
import {
  comparableRow,
  rank,
  scoredNote,
  METRICS,
  type Board as BoardData,
  type BoardRow,
  type MetricKey,
} from "@getnyx/benchmark-client";
import {
  RankedBars,
  fmtRate,
  fmtSeconds,
  fmtBytes,
  fmtInt,
  fmtDate,
} from "@getnyx/ui/react";

const SHOWN = METRICS.filter((m) => m.key !== "youden_j");

function scannerLabel(r: BoardRow) {
  return r.name + (r.nightly ? " nightly" : r.id === "nyx" ? " release" : "");
}

function versionLabel(r: BoardRow): string {
  if (r.nightly && r.id === "nyx")
    return r.commit ? `master ${r.commit.slice(0, 7)}` : "master";
  return r.version;
}

export default function Board({
  board: b,
  metric = "f1",
}: {
  board: BoardData;
  metric?: MetricKey;
}) {
  // A dataset with no safe cases has no precision, F1 or FPR to rank by.
  const recallOnly = b.dataset.safe === 0;
  const key: MetricKey = recallOnly ? "recall" : metric;
  const meta = METRICS.find((m) => m.key === key)!;
  const ranked = rank(b.rows.filter((row) => comparableRow(row, b)), key);
  const unranked = b.rows.filter((row) => !comparableRow(row, b));
  const rows = [...ranked, ...unranked];
  const note = (row: BoardRow) => {
    const total = (row.nightly ? b.nightly : b.stable)!.dataset.case_count;
    return scoredNote(row.metrics, total, row.coverage) ??
      (row.status === "ok" && !comparableRow(row, b) ? `${fmtInt(total)} cases · different case set` : null);
  };
  const stableNyx = b.rows.find((r) => r.id === "nyx" && !r.nightly);
  const nightlyNyx = ranked.find((r) => r.id === "nyx" && r.nightly);
  const getDelta = (row: BoardRow) => {
    if (row !== nightlyNyx || !stableNyx || !comparableRow(stableNyx, b)) return null;
    const current = row.metrics[key], release = stableNyx.metrics[key];
    if (current == null || release == null) return null;
    const d = current - release;
    if (Math.abs(d) < 0.0005) return { text: "same", tone: "text-muted" };
    const improved = meta.better === "higher" ? d > 0 : d < 0;
    return {
      text: `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(3)}`,
      tone: improved ? "text-low" : "text-high",
    };
  };
  return (
    <div>
      <div className="mb-5 flex flex-wrap gap-x-8 gap-y-1 text-sm text-muted">
        {[b.stable, b.nightly].map((run) => run && (
          <span key={run.run_id}>
            <a className="nx-link" href={`/runs/${run.run_id}`}>
              {run.channel === "nightly" ? "Nightly run" : "Stable run"}
            </a>{" "}
            <time className="whitespace-nowrap" dateTime={run.created_at}>{fmtDate(run.created_at)}</time>
            {!run.scanners.some((s) => s.id === "nyx") && " (no Nyx result)"}
          </span>
        ))}
      </div>
      <div className="nx-standings">
        {ranked.length > 0 && <div className="nx-chart-heading" aria-hidden="true">
          <span>Scanner</span><span>{meta.label}</span>
        </div>}
        {ranked.length > 0 && <RankedBars
          title={`${b.dataset.title}, ranked by ${meta.label}`}
          max={1}
          rows={ranked.map((s) => {
            const d = getDelta(s);
            const isNyx = s.id === "nyx";
            const focus = isNyx && (s.nightly || !nightlyNyx);
            return {
              key: s.key,
              text: `${scannerLabel(s)} ${versionLabel(s)}${d ? `, ${d.text} vs release` : ""}`,
              label: (
                <span className={isNyx ? "font-semibold" : undefined}>
                  {scannerLabel(s)}
                </span>
              ),
              sub: <span className="font-mono">{versionLabel(s)}</span>,
              value: s.metrics[key],
              display: fmtRate(s.metrics[key]),
              kind: focus ? "focus" : isNyx ? "ring" : "other",
              extra: d && (
                <span className="block text-[0.8125rem] font-normal text-muted">
                  <span className={`font-semibold ${d.tone}`}>{d.text}</span> vs release
                </span>
              ),
            };
          })}
        />}
        {recallOnly && <p className="nx-hint mt-3">This dataset has no safe cases, so scanners are ranked by recall.</p>}
        <details className="nx-more mt-5 border-t border-line" open={unranked.length > 0}>
          <summary>All numbers</summary>
          <div className="nx-table-wrap">
            <table className="nx-table nx-table-stack nx-detail-scores">
              <caption className="sr-only">
                {b.dataset.title} scanner results
              </caption>
              <thead>
                <tr>
                  <th scope="col">Scanner</th>
                  <th scope="col">Version</th>
                  {SHOWN.map((m) => (
                    <th
                      key={m.key}
                      scope="col"
                      className="num"
                    >
                      {m.label}
                    </th>
                  ))}
                  <th scope="col" className="num">
                    TP / FP / TN / FN
                  </th>
                  <th scope="col" className="num">
                    Scan time
                  </th>
                  <th scope="col" className="num">
                    Memory
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => {
                  const d = getDelta(s);
                  const coverage = note(s);
                  return (
                    <tr
                      key={s.key}
                      className={
                        s.nightly && b.stable ? "sm:bg-bg-2" : undefined
                      }
                    >
                      <th
                        scope="row"
                        className="font-semibold"
                      >
                        {scannerLabel(s)}
                        {s.status !== "ok" && (
                          <span className="nx-badge nx-sev-high ml-2">
                            {s.status}
                          </span>
                        )}
                        {coverage && (
                          <span className="block text-xs font-normal text-muted">
                            {coverage}
                          </span>
                        )}
                      </th>
                      <td
                        data-label="Version"
                        className="whitespace-nowrap font-mono text-xs text-muted"
                      >
                        {versionLabel(s)}
                      </td>
                      {SHOWN.map((m) => (
                        <td
                          key={m.key}
                          data-label={m.label}
                          className={`num${m.key === key ? " font-semibold" : ""}`}
                        >
                          <span>
                            {fmtRate(s.metrics[m.key])}
                            {m.key === key && d && (
                              <span className={`ml-2 text-[0.8125rem] sm:ml-0 sm:block ${d.tone}`}>
                                {d.text}<span className="sr-only"> vs release</span>
                              </span>
                            )}
                          </span>
                        </td>
                      ))}
                      <td
                        data-label="TP / FP / TN / FN"
                        className="num text-fg-2"
                      >
                        {fmtInt(s.metrics.tp)} / {fmtInt(s.metrics.fp)} /{" "}
                        {fmtInt(s.metrics.tn)} / {fmtInt(s.metrics.fn)}
                      </td>
                      <td data-label="Scan time" className="num">
                        {fmtSeconds(s.scan_seconds_median)}
                      </td>
                      <td data-label="Memory" className="num">
                        {fmtBytes(s.peak_rss_bytes)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </div>
  );
}
