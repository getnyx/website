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

function versionLabel(r: BoardRow): string {
  if (r.nightly && r.id === "nyx")
    return r.commit ? `master ${r.commit.slice(0, 7)}` : "master";
  return r.version;
}

function delta(
  row: BoardRow,
  base: BoardRow | undefined,
  key: MetricKey,
): string | null {
  const a = row.metrics[key];
  const b = base?.metrics[key];
  if (a == null || b == null) return null;
  const d = a - b;
  if (Math.abs(d) < 0.0005) return "same";
  return `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(3)}`;
}

export default function Board({
  board: b,
  metric = "f1",
}: {
  board: BoardData;
  metric?: MetricKey;
}) {
  const meta = METRICS.find((m) => m.key === metric)!;
  // A dataset with no safe cases has no precision, F1 or FPR to rank by.
  const recallOnly = b.dataset.safe === 0;
  const key: MetricKey = recallOnly ? "recall" : metric;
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
  const getDelta = (row: BoardRow) => row === nightlyNyx && stableNyx && comparableRow(stableNyx, b)
    ? delta(row, stableNyx, key) : null;
  return (
    <div>
      <p className="text-sm text-muted">
        {b.stable && (
          <>
            <a className="nx-link" href={`/runs/${b.stable.run_id}`}>
              Stable run
            </a>{" "}
            {fmtDate(b.stable.created_at)}
          </>
        )}
        {b.stable && b.nightly && " · "}
        {b.nightly && (
          <>
            <a className="nx-link" href={`/runs/${b.nightly.run_id}`}>
              Nightly run
            </a>{" "}
            {fmtDate(b.nightly.created_at)}
          </>
        )}
      </p>
      <div className="nx-card mt-3">
        {ranked.length > 0 && <RankedBars
          title={`${b.dataset.title}, ranked by ${recallOnly ? "Recall" : meta.label}`}
          max={1}
          rows={ranked.map((s) => {
            const d = getDelta(s);
            const isNyx = s.id === "nyx";
            const focus = isNyx && (s.nightly || !nightlyNyx);
            return {
              key: s.key,
              text: `${s.name}${s.nightly ? " nightly" : ""} ${versionLabel(s)}`,
              label: (
                <span className={isNyx ? "font-semibold" : undefined}>
                  {s.name}
                  {s.nightly && (
                    <span className="nx-badge ml-1.5">nightly</span>
                  )}
                </span>
              ),
              sub: <span className="font-mono">{versionLabel(s)}</span>,
              value: s.metrics[key],
              display: fmtRate(s.metrics[key]),
              kind: focus ? "focus" : isNyx ? "ring" : "other",
              extra: d && (
                <span className="block text-xs font-normal text-muted">
                  {d === "same" ? "same" : `${d} vs release`}
                </span>
              ),
            };
          })}
        />}
        <details className="nx-more mt-4 border-t border-line pt-3" open={unranked.length > 0}>
          <summary>All numbers</summary>
          <div>
            <div className="nx-table-wrap">
              <table className="nx-table nx-table-stack">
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
                          s.nightly && b.stable ? "bg-bg-2" : undefined
                        }
                      >
                        <th
                          scope="row"
                          className="sm:whitespace-nowrap font-semibold"
                        >
                          {s.name}
                          {s.nightly && (
                            <span className="nx-badge ml-2">nightly</span>
                          )}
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
                            {fmtRate(s.metrics[m.key])}
                            {m.key === key && d && (
                              <span className="block text-xs font-normal text-muted">
                                {d}
                              </span>
                            )}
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
          </div>
        </details>
      </div>
      {recallOnly && <p className="nx-hint mt-2">Recall only: this dataset has no safe cases.</p>}
    </div>
  );
}
