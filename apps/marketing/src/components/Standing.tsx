/**
 * The home page's benchmark summary: where Nyx (the nightly build where it has
 * run) stands on the independent datasets, as three numbers and one chart.
 * The benchmark site has the rest.
 */
import { fmtFactor, shortTitle, standing, type BenchmarkIndex } from "@getnyx/benchmark-client";
import { DotStrip, NyxLegend, StatTiles } from "@getnyx/ui/react";

export default function Standing({ index, bench }: { index: BenchmarkIndex; bench: string }) {
  const s = standing(index);
  if (s.datasets.length === 0) return null;
  const nightly = s.channel === "nightly";
  const who = nightly ? "Nyx nightly" : "Nyx";
  return (
    <div className="grid gap-8">
      <StatTiles
        items={[
          {
            key: "first",
            value: (
              <>
                {s.first}
                <small>of {s.datasets.length}</small>
              </>
            ),
            label: `independent datasets where ${who} scores best`,
          },
          {
            key: "rank",
            value: (
              <>
                {s.avgRank === null ? "n/a" : s.avgRank.toFixed(1)}
                {s.avgField !== null && <small>of {Math.round(s.avgField)}</small>}
              </>
            ),
            label: "average place among the scanners run",
          },
          {
            key: "speed",
            value: s.speedup === null ? "n/a" : fmtFactor(s.speedup),
            label: s.speedup !== null && s.speedup < 1 ? "slower than the typical other scanner" : "faster than the typical other scanner",
          },
        ]}
      />
      <DotStrip
        title="Accuracy per independent dataset"
        legend={<NyxLegend focus={who} ring={nightly ? `Nyx release` : undefined} />}
        format={(v) => v.toFixed(2)}
        rows={s.datasets.map((d) => ({
          key: d.dataset.id,
          text: `${d.dataset.title}${d.metric === "recall" ? ", recall" : ", F1"}`,
          label: (
            <a className="no-underline hover:underline" href={`${bench}/datasets/${d.dataset.id}`}>
              {shortTitle(d.dataset)}
            </a>
          ),
          aside: d.metric === "recall" ? "recall" : undefined,
          marks: d.entries.map((e, i) => ({
            key: `${e.id}-${i}`,
            name: e.nyx === "nightly" ? "Nyx nightly" : e.nyx === "stable" ? "Nyx release" : e.name,
            value: e.value,
            kind: e === d.nyx ? "focus" : e.nyx ? "ring" : "other",
            display: e.value === null ? undefined : e.value.toFixed(2),
            note: e.full ? undefined : "scored on its languages only",
          })),
        }))}
      />
    </div>
  );
}
