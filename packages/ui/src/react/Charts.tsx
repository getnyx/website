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

export type CompareLine = { key: string; name: string; value: number | null; display: string; kind: MarkKind };
export type CompareGroup = { key: string; label: ReactNode; text: string; aside?: string; lines: CompareLine[]; max: number };

/**
 * One small block per item (a dataset), each a few thin bars with the name on
 * the left and the value on the right: Nyx, and whoever it is measured against.
 * Fixed sizes, nothing positioned, so it can't spill on a narrow screen.
 */
export function CompareRows({ groups, title }: { groups: CompareGroup[]; title: string }) {
  return (
    <ul className="nx-chart grid gap-x-12 gap-y-6 md:grid-cols-2" aria-label={title}>
      {groups.map((g) => (
        <li key={g.key} aria-label={`${g.text}. ${g.lines.map((l) => `${l.name} ${l.display}`).join("; ")}`}>
          <div className="mb-2 flex flex-wrap items-baseline gap-x-2 text-sm font-medium text-fg">
            {g.label}
            {g.aside && <span className="text-xs font-normal text-muted">{g.aside}</span>}
          </div>
          <div className="grid gap-1.5" aria-hidden="true">
            {g.lines.map((l) => (
              <div key={l.key} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_3.5rem] items-center gap-3 text-xs">
                <span className={`truncate ${l.kind === "focus" ? "font-medium text-fg" : "text-muted"}`}>{l.name}</span>
                <span className="nx-bar-track nx-bar-thin">
                  {l.value !== null && <span className="nx-bar" data-kind={l.kind} style={{ width: `${Math.max(2, (Math.min(l.value, g.max) / g.max) * 100)}%` }} />}
                </span>
                <span className={`text-right ${l.kind === "focus" ? "font-semibold text-fg" : "text-fg-2"}`}>{l.display}</span>
              </div>
            ))}
          </div>
        </li>
      ))}
    </ul>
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
            <div className="min-w-0 text-sm leading-tight">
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
  const every = Math.max(1, Math.ceil((xs.length - 1) / 3));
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
        <div className="relative h-56">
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
                  data-edge={xs.length === 1 ? undefined : p.x === xs[0] ? "left" : p.x === xs[xs.length - 1] ? "right" : undefined}
                  data-tip={`${s.name}, ${p.x}: ${format(p.y)}`}
                  role="img"
                  aria-label={`${s.name}, ${p.x}: ${format(p.y)}`}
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
            (i % every === 0 && xs.length - 1 - i >= every) || i === xs.length - 1 ? (
              <span
                key={x}
                className={`absolute top-1 whitespace-nowrap ${i !== 0 && i !== xs.length - 1 ? "hidden md:inline" : ""}`}
                style={{ left: `${xPct(i)}%`, transform: xs.length <= 1 ? "translateX(-50%)" : i === 0 ? "none" : i === xs.length - 1 ? "translateX(-100%)" : "translateX(-50%)" }}
              >
                <span className="md:hidden">{x.split(" (")[0]}</span>
                <span className="hidden md:inline">{x}</span>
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
