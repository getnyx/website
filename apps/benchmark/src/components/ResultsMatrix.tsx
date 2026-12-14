/**
 * The complete F1 table is server-rendered. On narrow screens the default
 * view shows one dataset. Explicit choices of dataset and metric are linkable.
 *
 * Each column is the newest stable run, with Nyx's newest nightly build as its
 * own row. A scanner that reads only some of a dataset's languages is scored on
 * those cases alone: its cell is marked and it never counts as the column's best.
 */
import { useEffect, useMemo, useState } from "react";
import {
  boards,
  comparableRow,
  scoredNote,
  shortTitle,
  type BenchmarkIndex,
  type Board,
  type BoardRow,
} from "@getnyx/benchmark-client";
import { fmtBytes, fmtDate, fmtInt, fmtSeconds } from "@getnyx/ui/react";

type ViewKey = "f1" | "precision" | "recall" | "fpr" | "time" | "memory";
type View = {
  key: ViewKey;
  label: string;
  better: "higher" | "lower";
  note: string;
};

const VIEWS: View[] = [
  {
    key: "f1",
    label: "F1",
    better: "higher",
    note: "Balance of precision and recall. Recall where a dataset has no safe cases.",
  },
  {
    key: "precision",
    label: "Precision",
    better: "higher",
    note: "Share of flagged cases that are really vulnerable.",
  },
  {
    key: "recall",
    label: "Recall",
    better: "higher",
    note: "Share of vulnerable cases flagged.",
  },
  {
    key: "fpr",
    label: "False positives",
    better: "lower",
    note: "Share of safe cases flagged.",
  },
  {
    key: "time",
    label: "Scan time",
    better: "lower",
    note: "Median scan time.",
  },
  {
    key: "memory",
    label: "Memory",
    better: "lower",
    note: "Peak memory of one scan.",
  },
];

type Row = { key: string; id: string; name: string; versions: Set<string>; nyx: boolean };

const rowKey = (r: BoardRow) =>
  r.id === "nyx" ? (r.nightly ? "nyx:nightly" : "nyx:stable") : r.id;
const masterLabel = (commit?: string | null) =>
  commit ? `master ${commit.slice(0, 7)}` : "master";
const versionLabel = (r: BoardRow) =>
  r.id === "nyx" && r.nightly ? masterLabel(r.commit) : r.version;
const canHighlight = (r: BoardRow, b: Board, view: ViewKey) => comparableRow(r, b) && (
  (view !== "time" && view !== "memory") || r.run_id === (b.stable ?? b.nightly)?.run_id
);

function valueOf(r: BoardRow, b: Board, view: ViewKey): number | null {
  if (r.status === "failed") return null;
  const recallOnly = b.dataset.safe === 0;
  switch (view) {
    case "f1":
      return recallOnly ? r.metrics.recall : r.metrics.f1;
    case "precision":
      return recallOnly ? null : r.metrics.precision;
    case "recall":
      return r.metrics.recall;
    case "fpr":
      return recallOnly ? null : r.metrics.fpr;
    case "time":
      return r.scan_seconds_median;
    case "memory":
      return r.peak_rss_bytes;
  }
}

function show(v: number | null, view: ViewKey): string {
  if (v === null) return "–";
  if (view === "time") return fmtSeconds(v);
  if (view === "memory") return fmtBytes(v);
  return v.toFixed(2);
}

function updateFilter(key: "metric" | "dataset", value: string) {
  const url = new URL(window.location.href);
  if (value === (key === "metric" ? "f1" : "all")) url.searchParams.delete(key);
  else url.searchParams.set(key, value);
  window.history.replaceState(window.history.state, "", url);
}

// Keep adjacent editions of a benchmark under one heading, with the language
// as the link below. A short title without an edition can stand on its own.
function groupColumns(columns: Board[]) {
  const groups: { name: string; columns: { board: Board; label: string }[] }[] = [];
  for (const board of columns) {
    const title = shortTitle(board.dataset);
    const split = board.dataset.first_party ? -1 : title.indexOf(" ");
    const name = board.dataset.first_party
      ? "First-party"
      : split === -1 ? "Independent" : title.slice(0, split);
    if (groups.at(-1)?.name !== name) groups.push({ name, columns: [] });
    groups.at(-1)!.columns.push({ board, label: title.slice(split + 1) });
  }
  return groups;
}

export default function ResultsMatrix({ index }: { index: BenchmarkIndex }) {
  const all = useMemo(() => boards(index), [index]);
  const latestNightly = useMemo(
    () => index.runs
      .filter((run) => run.channel === "nightly")
      .flatMap((run) => run.scanners)
      .find((scanner) => scanner.id === "nyx" && scanner.status === "ok" && scanner.commit),
    [index],
  );
  const [view, setView] = useState<ViewKey>("f1");
  const [dataset, setDataset] = useState("all");
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const metric = VIEWS.find((v) => v.key === q.get("metric"));
    if (metric) setView(metric.key);
    const id = q.get("dataset");
    if (id && all.some((b) => b.dataset.id === id)) setDataset(id);

    const media = window.matchMedia("(width < 64rem)");
    const onResize = () => setCompact(media.matches);
    onResize();
    media.addEventListener("change", onResize);
    return () => media.removeEventListener("change", onResize);
  }, [all]);

  function chooseMetric(key: ViewKey) {
    setView(key);
    updateFilter("metric", key);
  }

  const selected = all.find((b) => b.dataset.id === dataset) ?? (compact ? all[0] : undefined);
  const columns = selected ? [selected] : all;
  const independent = all.filter((b) => !b.dataset.first_party);
  const firstParty = all.filter((b) => b.dataset.first_party);

  // Rows: one per scanner, Nyx nightly and release kept apart. Order is fixed
  // (it does not change with the switch): scanners scored on the most
  // independent datasets first, then by their average F1 rank there.
  const rows = useMemo(() => {
    const m = new Map<string, Row & { n: number; rankSum: number }>();
    for (const b of all) {
      const ranked = b.rows
        .filter((r) => comparableRow(r, b) && valueOf(r, b, "f1") !== null)
        .sort((x, y) => valueOf(y, b, "f1")! - valueOf(x, b, "f1")!);
      for (const r of b.rows) {
        const k = rowKey(r);
        const row = m.get(k) ?? {
          key: k,
          id: r.id,
          name:
            r.id === "nyx"
              ? r.nightly
                ? "Nyx nightly"
                : "Nyx release"
              : r.name,
          versions: new Set<string>(),
          nyx: r.id === "nyx",
          n: 0,
          rankSum: 0,
        };
        row.versions.add(versionLabel(r));
        if (!b.dataset.first_party) {
          const i = ranked.indexOf(r);
          if (i >= 0) {
            row.n += 1;
            row.rankSum += i + 1;
          }
        }
        m.set(k, row);
      }
    }
    return [...m.values()].sort(
      (a, b) =>
        b.n - a.n ||
        a.rankSum / Math.max(a.n, 1) - b.rankSum / Math.max(b.n, 1),
    );
  }, [all]);

  const meta = VIEWS.find((v) => v.key === view)!;
  const groups = groupColumns(columns);
  const recallOnly = (b: Board) => view === "f1" && b.dataset.safe === 0;
  const undefinedRate = selected?.dataset.safe === 0 && (view === "precision" || view === "fpr");
  const selectedRows = selected
    ? rows.filter((row) =>
        selected.rows.some((r) => rowKey(r) === row.key) ||
        (selected.stable ?? selected.nightly)?.excluded_scanners?.some((e) => e.id === row.id),
      ).sort((a, b) => {
        const score = (row: Row) => {
          const result = selected.rows.find(r => rowKey(r) === row.key);
          const value = result && valueOf(result, selected, view);
          if (!result || value == null) return [2, 0] as const;
          return [canHighlight(result, selected, view) ? 0 : 1, meta.better === "higher" ? -value : value] as const;
        };
        const x = score(a), y = score(b);
        return x[0] - y[0] || x[1] - y[1];
      })
    : rows;
  const scale = selected && (view === "time" || view === "memory")
    ? Math.max(0, ...selected.rows.map((r) => valueOf(r, selected, view) ?? 0))
    : 1;

  // The best full-coverage value in each column, for bold.
  const best = new Map<string, number>();
  for (const b of columns) {
    const vs = b.rows
      .filter((r) => canHighlight(r, b, view))
      .map((r) => valueOf(r, b, view))
      .filter((v): v is number => v !== null);
    if (vs.length > 1)
      best.set(
        b.dataset.id,
        meta.better === "higher" ? Math.max(...vs) : Math.min(...vs),
      );
  }

  const cell = (row: Row, b: Board, split: boolean) => {
    const sp = split ? " nx-matrix-split" : "";
    const r = b.rows.find((x) => rowKey(x) === row.key);
    const excluded = !r
      ? (b.stable ?? b.nightly)?.excluded_scanners?.find((e) => e.id === row.id)
      : undefined;
    if (excluded)
      return (
        <td
          key={b.dataset.id}
          data-label={shortTitle(b.dataset)}
          className={`num text-muted${sp}`}
          title={`Not run: ${excluded.reason}`}
        >
          {selected ? (
            <details className="whitespace-normal text-left text-sm">
              <summary className="cursor-pointer">Excluded</summary>
              {excluded.reason}
            </details>
          ) : "n/a"}
        </td>
      );
    if (!r)
      return (
        <td
          key={b.dataset.id}
          data-label={shortTitle(b.dataset)}
          className={`num text-muted${sp}`}
          aria-label="not run"
        >
          –
        </td>
      );
    if (r.status === "failed")
      return (
        <td key={b.dataset.id} data-label={shortTitle(b.dataset)} className={`num text-muted${sp}`}>
          failed
        </td>
      );
    const v = valueOf(r, b, view);
    const partial = !comparableRow(r, b);
    const top =
      canHighlight(r, b, view) &&
      v !== null &&
      best.get(b.dataset.id) !== undefined &&
      Math.abs(v - best.get(b.dataset.id)!) <
        (view === "time" || view === "memory" ? 1e-9 : 0.005);
    const total = (r.nightly ? b.nightly : b.stable)?.dataset.case_count ?? b.dataset.case_count;
    const note = scoredNote(r.metrics, total) ?? (partial ? (r.status === "ok" ? "Different case set" : r.status) : null);
    return (
      <td
        key={b.dataset.id}
        data-label={shortTitle(b.dataset)}
        className={`num${top ? " nx-best" : ""}${partial || v === null ? " text-muted" : ""}${sp}`}
        title={!selected && r.id === "nyx" && r.nightly ? versionLabel(r) : undefined}
      >
        <span className={selected ? "nx-matrix-value" : undefined}>
          {selected && v !== null && scale > 0 && (
            <span className="nx-bar-track" aria-hidden="true">
              <span
                className="nx-bar"
                data-kind={top ? "focus" : "other"}
                style={{ width: `${(v / scale) * 100}%` }}
              />
            </span>
          )}
          <span>{show(v, view)}</span>
        </span>
        {note && <span className="block whitespace-normal text-xs text-muted">{note}</span>}
      </td>
    );
  };

  return (
    <div>
      <div className="nx-results-controls">
        <div className="nx-results-metrics" role="group" aria-label="Metric">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              type="button"
              aria-pressed={view === v.key}
              onClick={() => chooseMetric(v.key)}
              title={v.note}
            >
              {v.label}
            </button>
          ))}
        </div>
        <select
          className="nx-select md:hidden"
          aria-label="Metric"
          value={view}
          onChange={(e) => chooseMetric(e.currentTarget.value as ViewKey)}
        >
          {VIEWS.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}
        </select>
        <select
          className="nx-select min-w-0"
          aria-label="Dataset"
          value={selected?.dataset.id ?? "all"}
          onChange={(e) => {
            const id = e.currentTarget.value;
            setDataset(id);
            updateFilter("dataset", id);
          }}
        >
          {!compact && <option value="all">All datasets</option>}
          {[independent, firstParty].map((list, i) => list.length > 0 && (
            <optgroup key={i} label={i ? "First-party" : "Independent"}>
              {list.map(({ dataset: d }) => (
                <option key={d.id} value={d.id}>{shortTitle(d)}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      <div className="nx-table-wrap">
        <table
          className="nx-table nx-matrix nx-results"
          data-single={selected ? "" : undefined}
          data-metric={view}
        >
          <caption>
            <span className="sr-only" aria-live="polite">
              {selected ? shortTitle(selected.dataset) : "All datasets"}, {meta.label}
            </span>
            <span className="nx-results-key">
              {selected && (
                <a className="nx-link" href={`/datasets/${selected.dataset.id}`}>
                  {shortTitle(selected.dataset)} · {fmtInt(selected.dataset.case_count)} cases
                </a>
              )}
              {best.size > 0 && <strong className="nx-best">Best comparable result</strong>}
              {undefinedRate && <span>This dataset has no safe cases.</span>}

              {!selected && <span>– No result</span>}
              {!selected && columns.some((b) => (b.stable ?? b.nightly)?.excluded_scanners?.length) && <span>n/a Excluded</span>}
              {!selected && columns.some(recallOnly) && <span>† Recall only</span>}
            </span>
          </caption>
          <thead>
            {selected ? (
              <tr>
                <th scope="col">Scanner</th>
                <th scope="col" className="num">
                  {recallOnly(selected) ? "Recall" : meta.label}
                </th>
              </tr>
            ) : (
              <>
                <tr className="nx-matrix-group">
                  <th scope="col" rowSpan={2}>Scanner</th>
                  {groups.map((group) => (
                    <th scope="colgroup" key={group.columns[0]!.board.dataset.id} colSpan={group.columns.length}>
                      {group.name}
                    </th>
                  ))}
                </tr>
                <tr>
                  {groups.flatMap((group) => group.columns.map(({ board, label }, i) => (
                    <th
                      key={board.dataset.id}
                      scope="col"
                      className={i === 0 ? "nx-matrix-split" : undefined}
                    >
                      <a href={`/datasets/${board.dataset.id}`} aria-label={shortTitle(board.dataset)}>
                        {label}
                      </a>
                      {recallOnly(board) && <sup aria-label="recall only">†</sup>}
                    </th>
                  )))}
                </tr>
              </>
            )}
          </thead>
          <tbody>
            {selectedRows.map((row) => {
              const run = selected?.rows.find((r) => rowKey(r) === row.key);
              const overviewVersion = row.key === "nyx:nightly"
                ? masterLabel(latestNightly?.commit)
                : [...row.versions].join(", ");
              const version = run ? versionLabel(run) : selected ? null : overviewVersion;
              return (
                <tr key={row.key} data-nyx={row.nyx ? "" : undefined}>
                  <th scope="row">
                    <span className="block font-semibold">{row.name}</span>
                    {version && <span className="block font-mono text-xs font-normal text-muted">{version}</span>}
                    {row.nyx && run && (
                      <a className="nx-link mt-1 block text-xs font-normal" href={`/runs/${run.run_id}`}>
                        <time dateTime={run.created_at}>{fmtDate(run.created_at)}</time>
                      </a>
                    )}
                  </th>
                  {groups.flatMap((group) => group.columns.map(({ board }, i) => cell(row, board, !selected && i === 0)))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
