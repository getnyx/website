/**
 * One dataset's current standings: every scanner from the newest stable run,
 * plus Nyx's newest nightly build, as ranked bars over the full table.
 */
import {
  coverageNote,
  rank,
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
  const rows = rank(b.rows, key);
  const stableNyx = b.rows.find((r) => r.id === "nyx" && !r.nightly);
  const nightlyNyx = b.rows.find((r) => r.id === "nyx" && r.nightly);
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
        <RankedBars
          title={`${b.dataset.title}, ranked by ${recallOnly ? "Recall" : meta.label}`}
          max={1}
          rows={rows.map((s) => {
            const d =
              s.nightly && s.id === "nyx" && b.stable
                ? delta(s, stableNyx, key)
                : null;
            const isNyx = s.id === "nyx";
            const focus = isNyx && (s.nightly || !nightlyNyx);
            const note = coverageNote(s.coverage);
            return {
              key: s.key,
              text: `${s.name}${s.nightly ? " nightly" : ""} ${versionLabel(s)}${note ? `, ${note}` : ""}`,
              label: (
                <span className={isNyx ? "font-semibold" : undefined}>
                  {s.name}
                  {s.nightly && (
                    <span className="nx-badge ml-1.5">nightly</span>
                  )}
                  {s.status !== "ok" && (
                    <span className="nx-badge nx-sev-high ml-1.5">
                      {s.status}
                    </span>
                  )}
                </span>
              ),
              sub: note ?? <span className="font-mono">{versionLabel(s)}</span>,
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
        />
        <details className="nx-more mt-4 border-t border-line pt-3">
          <summary>All numbers</summary>
          <div>
            <div className="nx-table-wrap">
              <table className="nx-table nx-table-stack">
                <caption className="sr-only">
                  {b.dataset.title}, ranked by{" "}
                  {recallOnly ? "Recall" : meta.label}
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
                        aria-sort={
                          m.key === key
                            ? m.better === "higher"
                              ? "descending"
                              : "ascending"
                            : undefined
                        }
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
                    const d =
                      s.nightly && s.id === "nyx" && b.stable
                        ? delta(s, stableNyx, key)
                        : null;
                    return (
                      <tr
                        key={s.key}
                        className={
                          s.nightly && b.stable ? "bg-bg-2" : undefined
                        }
                      >
                        <th
                          scope="row"
                          className="whitespace-nowrap font-semibold"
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
                          {coverageNote(s.coverage) && (
                            <span className="block text-xs font-normal text-muted">
                              {coverageNote(s.coverage)}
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
      {recallOnly && (
        <p className="nx-hint mt-2">
          Every case here is a real vulnerable flow and there are no safe cases,
          so only recall is measured and the table is ranked by it.
        </p>
      )}
      {rows.some((r) => coverageNote(r.coverage)) && (
        <p className="nx-hint mt-2">
          Scanners that read only some languages are scored on cases in those
          languages, so compare their rates with that in mind.
        </p>
      )}
      {!nightlyNyx && (
        <p className="nx-hint mt-2">No nightly run on this dataset yet.</p>
      )}
    </div>
  );
}
