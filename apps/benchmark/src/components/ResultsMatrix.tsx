/**
 * Every scanner against every dataset in one table: rows are scanners, columns
 * are datasets, and a switch above picks the number shown. Server-rendered on
 * F1, so the table is in the HTML; the choice is mirrored in the URL.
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
import { fmtBytes, fmtSeconds } from "@getnyx/ui/react";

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
    note: "Share of safe cases flagged. Lower is better.",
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
    note: "Peak memory of one scan. Lower is better.",
  },
];

type Row = { key: string; id: string; name: string; sub: string; nyx: boolean };

const rowKey = (r: BoardRow) =>
  r.id === "nyx" ? (r.nightly ? "nyx:nightly" : "nyx:stable") : r.id;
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

function readView(): ViewKey | null {
  if (typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("metric");
  return VIEWS.some((x) => x.key === v) ? (v as ViewKey) : null;
}

export default function ResultsMatrix({ index }: { index: BenchmarkIndex }) {
  const [view, setView] = useState<ViewKey>("f1");
  useEffect(() => {
    const v = readView();
    if (v) setView(v);
  }, []);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (view === "f1") q.delete("metric");
    else q.set("metric", view);
    const s = q.toString();
    window.history.replaceState(
      null,
      "",
      s ? `?${s}` : window.location.pathname,
    );
  }, [view]);

  const all = useMemo(() => boards(index), [index]);
  const independent = all.filter((b) => !b.dataset.first_party);
  const firstParty = all.filter((b) => b.dataset.first_party);
  const columns = [...independent, ...firstParty];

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
          sub:
            r.id === "nyx" && r.nightly
              ? r.commit
                ? `master ${r.commit.slice(0, 7)}`
                : "master"
              : r.version,
          nyx: r.id === "nyx",
          n: 0,
          rankSum: 0,
        };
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
          className={`num text-muted${sp}`}
          title={`Not run: ${excluded.reason}`}
        >
          n/a
        </td>
      );
    if (!r)
      return (
        <td
          key={b.dataset.id}
          className={`num text-subtle${sp}`}
          aria-label="not run"
        >
          –
        </td>
      );
    if (r.status === "failed")
      return (
        <td key={b.dataset.id} className={`num text-muted${sp}`}>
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
        className={`num${top ? " nx-best" : ""}${partial ? " text-muted" : ""}${v === null ? " text-subtle" : ""}${sp}`}
      >
        {show(v, view)}
        {note && <span className="block text-xs text-muted">{note}</span>}
      </td>
    );
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="nx-seg" role="group" aria-label="Number shown">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              type="button"
              aria-pressed={view === v.key}
              onClick={() => setView(v.key)}
              title={v.note}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      <div className="nx-table-wrap">
        <table className="nx-table nx-matrix">
          <caption aria-live="polite" className="sr-only">{meta.label} by scanner and dataset</caption>
          <thead>
            <tr className="nx-matrix-group">
              <td />
              <th scope="colgroup" colSpan={independent.length}>
                Independent datasets
              </th>
              {firstParty.length > 0 && (
                <th
                  scope="colgroup"
                  colSpan={firstParty.length}
                  className="nx-matrix-split"
                >
                  First-party
                </th>
              )}
            </tr>
            <tr>
              <th scope="col">Scanner</th>
              {columns.map((b, i) => (
                <th
                  key={b.dataset.id}
                  scope="col"
                  className={`num${i === independent.length ? " nx-matrix-split" : ""}`}
                >
                  <a href={`/datasets/${b.dataset.id}`}>
                    {shortTitle(b.dataset)}
                  </a>
                  {view === "f1" && b.dataset.safe === 0 && (
                    <span className="nx-matrix-tag">recall</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} data-nyx={row.nyx ? "" : undefined}>
                <th scope="row">
                  <span className="block font-semibold">{row.name}</span>
                  <span className="block font-mono text-xs font-normal text-muted">
                    {row.sub}
                  </span>
                </th>
                {columns.map((b, i) => cell(row, b, i === independent.length))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
