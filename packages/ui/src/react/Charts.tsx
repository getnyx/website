/**
 * Small, dependency-free charts drawn in HTML (and SVG only for lines), so their
 * text stays at reading size on a phone instead of shrinking with a viewBox.
 * Every chart has a text equivalent: values on hover and focus, in an
 * accessible label, and in a table or list nearby.
 *
 * Charts that compare scanners pick out Nyx: a filled accent mark for the build
 * being compared, an accent ring for the other Nyx build, and gray for every
 * other scanner (--nx-chart-other, checked for contrast on both themes).
 */
import type { ReactNode } from "react";

export type MarkKind = "focus" | "ring" | "other";

const fmtDefault = (v: number) => v.toFixed(3);
const slug = (s: string) => s.replace(/[^a-z0-9]+/gi, "-").toLowerCase();

/** The legend for charts that pick out Nyx. */
export function NyxLegend({ focus, ring, other = "Other scanners" }: { focus: string; ring?: string; other?: string }) {
  return (
    <div className="nx-chart-legend" aria-hidden="true">
      <span>
        <span className="nx-dot" data-kind="focus" style={{ position: "static", transform: "none", width: "auto", height: "auto" }}>
          <i />
        </span>
        {focus}
      </span>
      {ring && (
        <span>
          <span className="nx-dot" data-kind="ring" style={{ position: "static", transform: "none", width: "auto", height: "auto" }}>
            <i />
          </span>
          {ring}
        </span>
      )}
      <span>
        <span className="nx-dot" data-kind="other" style={{ position: "static", transform: "none", width: "auto", height: "auto" }}>
          <i />
        </span>
        {other}
      </span>
    </div>
  );
}

export type StripMark = { key: string; name: string; value: number | null; kind: MarkKind; display?: string; note?: string };
export type StripRow = { key: string; label: ReactNode; text: string; aside?: ReactNode; marks: StripMark[] };

/**
 * One row per item, each a track with a dot per scanner. Reads at a glance where
 * Nyx sits in the field. `scale: "log"` suits times.
 */
export function DotStrip({
  rows,
  title,
  domain = [0, 1],
  scale = "linear",
  ticks,
  format = fmtDefault,
  legend,
}: {
  rows: StripRow[];
  title: string;
  domain?: [number, number];
  scale?: "linear" | "log";
  ticks?: number[];
  format?: (v: number) => string;
  legend?: ReactNode;
}) {
  const [lo, hi] = domain;
  const pos = (v: number) => {
    const t = scale === "log" ? (Math.log(Math.max(v, lo)) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)) : (v - lo) / (hi - lo);
    return Math.min(100, Math.max(0, t * 100));
  };
  const tickValues = ticks ?? [0, 0.25, 0.5, 0.75, 1].map((t) => lo + t * (hi - lo));
  const label = (m: StripMark) => `${m.name}: ${m.value === null ? "no result" : (m.display ?? format(m.value))}${m.note ? ` (${m.note})` : ""}`;
  const order: Record<MarkKind, number> = { other: 0, ring: 1, focus: 2 };
  return (
    <figure className="nx-chart grid gap-3" aria-label={title}>
      {legend}
      <div className="grid gap-x-6 gap-y-1 sm:grid-cols-[minmax(9rem,15rem)_1fr]" role="list">
        {rows.map((r) => (
          <div key={r.key} role="listitem" aria-label={`${r.text}. ${r.marks.map(label).join("; ")}`} className="contents">
            <div className="pt-2 text-sm leading-snug text-fg-2 sm:pt-1.5" aria-hidden="true">
              {r.label}
              {r.aside && <span className="ml-1 text-xs text-muted">{r.aside}</span>}
            </div>
            <div className="nx-chart-track mx-3 mt-3 sm:mt-0" aria-hidden="true">
              {tickValues.map((t) => (
                <span key={t} className="nx-chart-grid" style={{ left: `${pos(t)}%` }} />
              ))}
              {[...r.marks]
                .filter((m) => m.value !== null)
                .sort((a, b) => order[a.kind] - order[b.kind])
                .map((m) => (
                  <span key={m.key} className="nx-dot" data-kind={m.kind} style={{ left: `${pos(m.value!)}%` }} data-tip={label(m)} tabIndex={0}>
                    <i />
                    {m.kind === "focus" && <span className="nx-dot-label">{m.display ?? format(m.value!)}</span>}
                  </span>
                ))}
            </div>
          </div>
        ))}
        <div className="hidden sm:block" aria-hidden="true" />
        <div className="relative mx-3 h-5 text-xs text-muted" aria-hidden="true">
          {tickValues.map((t, i) => (
            <span
              key={t}
              className="absolute top-1"
              style={{ left: `${pos(t)}%`, transform: i === 0 ? "none" : i === tickValues.length - 1 ? "translateX(-100%)" : "translateX(-50%)" }}
            >
              {format(t)}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}

export type RankedBar = { key: string; label: ReactNode; text: string; sub?: ReactNode; value: number | null; display?: string; kind?: MarkKind; extra?: ReactNode };

/** Horizontal bars, one row each, with the value at the end. Rows keep the order given. */
export function RankedBars({ rows, max = 1, title, format = fmtDefault }: { rows: RankedBar[]; max?: number; title: string; format?: (v: number) => string }) {
  return (
    <ol className="nx-chart grid gap-2.5" aria-label={title}>
      {rows.map((r) => {
        const shown = r.value === null ? "n/a" : (r.display ?? format(r.value));
        return (
          <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[minmax(8rem,13rem)_minmax(0,1fr)_4.5rem]" aria-label={`${r.text}: ${shown}`}>
            <div className="min-w-0 text-sm leading-tight" aria-hidden="true">
              {r.label}
              {r.sub && <div className="text-xs text-muted">{r.sub}</div>}
            </div>
            <div className="order-3 col-span-2 sm:order-none sm:col-span-1" aria-hidden="true">
              <div className="nx-bar-track">
                {r.value !== null && <div className="nx-bar" data-kind={r.kind ?? "other"} style={{ width: `${Math.max(1.5, (Math.min(r.value, max) / max) * 100)}%` }} />}
              </div>
            </div>
            <div className={`text-right text-sm ${r.kind === "focus" ? "font-semibold" : "text-fg-2"}`} aria-hidden="true">
              {shown}
              {r.extra}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export type Bar = { label: string; value: number | null; display?: string; series?: number; kind?: MarkKind };

/** Simple labelled bars (the run page's per-scanner charts). */
export function BarChart({
  bars,
  max = 1,
  title,
  description,
  format = fmtDefault,
}: {
  bars: Bar[];
  max?: number;
  title: string;
  description?: string;
  format?: (v: number) => string;
}) {
  return (
    <figure className="w-full">
      <RankedBars
        title={description ? `${title}. ${description}` : title}
        max={max}
        format={format}
        rows={bars.map((b) => ({ key: b.label, label: b.label, text: b.label, value: b.value, display: b.display, kind: b.kind ?? (/^nyx\b/i.test(b.label) ? "focus" : "other") }))}
      />
    </figure>
  );
}

export type Series = { name: string; points: { x: string; y: number | null }[] };

/**
 * Line chart over ordered categories (for example run dates). The lines are SVG
 * stretched to the box; labels and points are HTML, so they keep their size.
 */
export function LineChart({
  series,
  title,
  yMax = 1,
  yLabel,
  format = fmtDefault,
}: {
  series: Series[];
  title: string;
  yMax?: number;
  yLabel: string;
  format?: (v: number) => string;
}) {
  const xs = Array.from(new Set(series.flatMap((s) => s.points.map((p) => p.x))));
  const xPct = (i: number) => (xs.length <= 1 ? 50 : (i / (xs.length - 1)) * 100);
  const yPct = (v: number) => (1 - Math.min(v, yMax) / yMax) * 100;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * yMax);
  const color = (si: number) => `var(--nx-series-${(si % 4) + 1})`;
  const every = Math.max(1, Math.ceil(xs.length / 5));
  const id = slug(title);
  return (
    <figure className="nx-chart w-full" aria-label={`${title} (${yLabel}). Values are listed in the table below the chart.`}>
      <div className="grid grid-cols-[2.5rem_1fr] gap-2">
        <div className="relative h-56 text-right text-xs text-muted" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${yPct(t)}%` }}>
              {format(t)}
            </span>
          ))}
        </div>
        <div className="relative h-56" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} className="absolute left-0 right-0 border-t border-line-soft" style={{ top: `${yPct(t)}%` }} />
          ))}
          <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {series.map((s, si) => {
              const pts = s.points.map((p) => ({ i: xs.indexOf(p.x), y: p.y })).filter((p): p is { i: number; y: number } => p.y !== null);
              const d = pts.map((p, k) => `${k ? "L" : "M"}${xPct(p.i)},${yPct(p.y)}`).join(" ");
              return <path key={s.name} id={`${id}-${si}`} d={d} fill="none" stroke={color(si)} strokeWidth={2} vectorEffect="non-scaling-stroke" />;
            })}
          </svg>
          {series.map((s, si) =>
            s.points.map((p) =>
              p.y === null ? null : (
                <span
                  key={`${s.name}-${p.x}`}
                  className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2"
                  style={{ left: `${xPct(xs.indexOf(p.x))}%`, top: `${yPct(p.y)}%` }}
                  data-tip={`${s.name}, ${p.x}: ${format(p.y)}`}
                  tabIndex={0}
                >
                  <i className="absolute inset-1 rounded-full" style={{ background: color(si), boxShadow: "0 0 0 2px var(--nx-surface)" }} />
                </span>
              ),
            ),
          )}
        </div>
        <div />
        <div className="relative h-5 text-xs text-muted" aria-hidden="true">
          {xs.map((x, i) =>
            i % every === 0 || i === xs.length - 1 ? (
              <span
                key={x}
                className="absolute top-1 whitespace-nowrap"
                style={{ left: `${xPct(i)}%`, transform: xs.length <= 1 ? "translateX(-50%)" : i === 0 ? "none" : i === xs.length - 1 ? "translateX(-100%)" : "translateX(-50%)" }}
              >
                {x}
              </span>
            ) : null,
          )}
        </div>
      </div>
      <figcaption className="mt-3 flex flex-wrap gap-4 text-sm text-muted">
        {series.map((s, si) => (
          <span key={s.name} className="inline-flex items-center gap-2">
            <span className="inline-block h-0.5 w-4" style={{ background: color(si) }} aria-hidden="true" />
            {s.name}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

/** A few headline numbers in a row; two across on a phone. */
export function StatTiles({ items }: { items: { value: ReactNode; label: ReactNode; key: string }[] }) {
  return (
    <dl className={`grid grid-cols-2 gap-3 ${items.length === 3 ? "lg:grid-cols-3" : items.length >= 4 ? "lg:grid-cols-4" : ""}`}>
      {items.map((it) => (
        <div key={it.key} className="nx-stat">
          <dt className="nx-stat-label order-2">{it.label}</dt>
          <dd className="nx-stat-value order-1">{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}
