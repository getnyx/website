/**
 * The home page's benchmark summary: one sentence on where Nyx (the nightly
 * build where it has run) stands on the independent datasets, and its accuracy
 * on each against the best other scanner. The benchmark site has the rest.
 */
import { fmtFactor, shortTitle, standing, type BenchmarkIndex } from "@getnyx/benchmark-client";
import { CompareRows, type CompareLine } from "@getnyx/ui/react";

export default function Standing({ index, bench }: { index: BenchmarkIndex; bench: string }) {
  const s = standing(index);
  if (s.datasets.length === 0) return null;
  return (
    <div className="grid gap-10">
      <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3">
        <h2 className="max-w-3xl text-[clamp(1.6rem,3vw,2.25rem)] font-bold leading-tight tracking-[-0.02em] text-fg" style={{ fontVariantNumeric: "tabular-nums" }}>
          First on <span className="text-accent">{s.first} of {s.datasets.length}</span> public benchmarks with comparable results
          {s.speedup !== null && s.speedup !== 1 && (
            <>, and <span className={s.speedup < 1 ? "text-high" : "text-accent"}>{fmtFactor(s.speedup)}</span> {s.speedup < 1 ? "slower" : "faster"} than the median scanner in matched runs</>
          )}
          .
        </h2>
        <a className="nx-link" href={bench}>All results →</a>
      </div>
      <CompareRows
        title="Accuracy per independent dataset"
        groups={s.datasets.map((d) => {
          const lines: CompareLine[] = [{ key: "nyx", name: d.nyx.nyx === "nightly" ? "Nyx nightly" : "Nyx", value: d.nyx.value, display: d.nyx.value?.toFixed(2) ?? "n/a", kind: "focus" }];
          if (d.best) lines.push({ key: "best", name: d.best.name, value: d.best.value, display: d.best.value?.toFixed(2) ?? "n/a", kind: "other" });
          return {
            key: d.dataset.id,
            text: shortTitle(d.dataset),
            label: (
              <a className="no-underline hover:underline" href={`${bench}/datasets/${d.dataset.id}`}>
                {shortTitle(d.dataset)}
              </a>
            ),
            aside: d.metric === "recall" ? "recall" : undefined,
            lines,
            max: 1,
          };
        })}
      />
    </div>
  );
}
