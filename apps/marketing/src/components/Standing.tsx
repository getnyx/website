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
  const who = s.channel === "nightly" ? "Nyx nightly" : "Nyx";
  return (
    <div className="grid gap-8">
      <p className="max-w-2xl text-lg text-fg" style={{ fontVariantNumeric: "tabular-nums" }}>
        {who} ranks first on <strong className="font-semibold text-accent">{s.first} of {s.datasets.length}</strong> independent datasets
        {s.speedup !== null && (
          <>
            {" "}and scans about <strong className="font-semibold text-accent">{fmtFactor(s.speedup)}</strong> {s.speedup < 1 ? "slower" : "faster"} than the median other scanner
          </>
        )}
        .
      </p>
      <CompareRows
        title="Accuracy per independent dataset"
        groups={s.datasets.map((d) => {
          const lines: CompareLine[] = [{ key: "nyx", name: who, value: d.nyx.value, display: d.nyx.value?.toFixed(2) ?? "n/a", kind: "focus" }];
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
