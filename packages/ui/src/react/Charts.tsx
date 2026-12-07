/**
 * Small, dependency-free SVG charts. Every chart has a text equivalent: either
 * a caption with the values or an adjacent HTML table, so results never depend
 * on reading a graphic.
 */

export type Bar = { label: string; value: number | null; display?: string; series?: number };

const fmtDefault = (v: number) => v.toFixed(3);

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
  const rowH = 30;
  const labelW = 132;
  const width = 560;
  const barW = width - labelW - 72;
  const height = bars.length * rowH + 8;
  const id = title.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  return (
    <figure className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto"
        role="img"
        aria-labelledby={`${id}-t ${id}-d`}
      >
        <title id={`${id}-t`}>{title}</title>
        <desc id={`${id}-d`}>
          {description ? `${description}. ` : ""}
          {bars.map((b) => `${b.label}: ${b.value === null ? "not available" : (b.display ?? format(b.value))}`).join("; ")}
        </desc>
        {bars.map((b, i) => {
          const y = i * rowH + 4;
          const w = b.value === null ? 0 : Math.max(1, (Math.min(b.value, max) / max) * barW);
          return (
            <g key={b.label} transform={`translate(0 ${y})`}>
              <text x={0} y={rowH / 2} dominantBaseline="middle" fontSize="13" fill="var(--nx-text-2)">
                {b.label}
              </text>
              <rect x={labelW} y={6} width={barW} height={rowH - 12} rx={3} fill="var(--nx-surface-2)" />
              {b.value !== null && (
                <rect
                  x={labelW}
                  y={6}
                  width={w}
                  height={rowH - 12}
                  rx={3}
                  fill={`var(--nx-series-${((b.series ?? i) % 4) + 1})`}
                />
              )}
              <text
                x={labelW + barW + 8}
                y={rowH / 2}
                dominantBaseline="middle"
                fontSize="13"
                fill="var(--nx-text)"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {b.value === null ? "n/a" : (b.display ?? format(b.value))}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

export type Series = { name: string; points: { x: string; y: number | null }[] };

/** Line chart over ordered categories (for example run dates). */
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
  const width = 640;
  const height = 240;
  const pad = { l: 44, r: 16, t: 12, b: 36 };
  const xs = Array.from(new Set(series.flatMap((s) => s.points.map((p) => p.x))));
  const xPos = (i: number) => pad.l + (xs.length <= 1 ? (width - pad.l - pad.r) / 2 : (i * (width - pad.l - pad.r)) / (xs.length - 1));
  const yPos = (v: number) => pad.t + (1 - Math.min(v, yMax) / yMax) * (height - pad.t - pad.b);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * yMax);
  const id = title.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  return (
    <figure className="w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" role="img" aria-labelledby={`${id}-t`}>
        <title id={`${id}-t`}>{`${title} (${yLabel}). Values are listed in the table below the chart.`}</title>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={width - pad.r} y1={yPos(t)} y2={yPos(t)} stroke="var(--nx-line-soft)" />
            <text x={pad.l - 8} y={yPos(t)} textAnchor="end" dominantBaseline="middle" fontSize="11" fill="var(--nx-muted)">
              {format(t)}
            </text>
          </g>
        ))}
        {xs.map((x, i) =>
          xs.length <= 8 || i % Math.ceil(xs.length / 8) === 0 ? (
            <text key={x} x={xPos(i)} y={height - 12} textAnchor="middle" fontSize="11" fill="var(--nx-muted)">
              {x}
            </text>
          ) : null,
        )}
        {series.map((s, si) => {
          const color = `var(--nx-series-${(si % 4) + 1})`;
          const pts = s.points
            .map((p) => ({ i: xs.indexOf(p.x), y: p.y }))
            .filter((p): p is { i: number; y: number } => p.y !== null);
          const d = pts.map((p, k) => `${k ? "L" : "M"}${xPos(p.i)},${yPos(p.y)}`).join(" ");
          return (
            <g key={s.name}>
              <path d={d} fill="none" stroke={color} strokeWidth={2} />
              {pts.map((p) => (
                <circle key={p.i} cx={xPos(p.i)} cy={yPos(p.y)} r={3} fill={color} />
              ))}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-4 text-sm text-muted">
        {series.map((s, si) => (
          <span key={s.name} className="inline-flex items-center gap-2">
            <span className="inline-block h-0.5 w-4" style={{ background: `var(--nx-series-${(si % 4) + 1})` }} aria-hidden="true" />
            {s.name}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
