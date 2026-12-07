/**
 * The dashboard's top: where Nyx stands across the datasets, as three numbers
 * and two charts. Nyx is the nightly build where it has run, else the release.
 */
import { fmtFactor, shortTitle, standing, type BenchmarkIndex, type DatasetStanding, type StandingEntry } from "@getnyx/benchmark-client";
import { DotStrip, NyxLegend, StatTiles, fmtSeconds, type StripMark } from "@getnyx/ui/react";

function marks(d: DatasetStanding, value: (e: StandingEntry) => number | null, fmt: (v: number) => string): StripMark[] {
  return d.entries.map((e, i) => ({
    key: `${e.id}-${i}`,
    name: e.nyx === "nightly" ? "Nyx nightly" : e.nyx === "stable" ? "Nyx release" : e.name,
    value: value(e),
    kind: e === d.nyx ? "focus" : e.nyx ? "ring" : "other",
    display: value(e) === null ? undefined : fmt(value(e)!),
    note: e.full ? undefined : "scored on its languages only",
  }));
}

export default function Overview({ index }: { index: BenchmarkIndex }) {
  const s = standing(index);
  const all = standing(index, { firstParty: true });
  if (s.datasets.length === 0) return null;
  const nightly = s.channel === "nightly";
  const who = nightly ? "Nyx nightly" : "Nyx";
  const slower = s.speedup !== null && s.speedup < 1;
  const seconds = all.datasets.flatMap((d) => d.entries.map((e) => e.seconds).filter((v): v is number => !!v && v > 0));
  const lo = Math.max(0.1, 10 ** Math.floor(Math.log10(Math.min(...seconds, 1))));
  const hi = 10 ** Math.ceil(Math.log10(Math.max(...seconds, 10)));
  const decades: number[] = [];
  for (let t = lo; t <= hi * 1.0001; t *= 10) decades.push(t);
  const row = (d: DatasetStanding) => ({
    key: d.dataset.id,
    text: `${d.dataset.title}${d.metric === "recall" ? ", recall" : ""}`,
    label: (
      <a className="no-underline hover:underline" href={`/datasets/${d.dataset.id}`}>
        {shortTitle(d.dataset)}
      </a>
    ),
    aside: [d.metric === "recall" ? "recall" : null, d.dataset.first_party ? "first-party" : null].filter(Boolean).join(" · ") || undefined,
  });
  return (
    <div className="grid gap-10">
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
            label: `${who}'s average place on them`,
          },
          {
            key: "speed",
            value: s.speedup === null ? "n/a" : fmtFactor(s.speedup),
            label: slower ? "slower than the typical other scanner" : "faster than the typical other scanner",
          },
        ]}
      />

      <section aria-labelledby="ov-acc">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="ov-acc" className="nx-h2">Accuracy</h2>
          <p className="text-sm text-muted">F1 per dataset (recall where there are no safe cases). Further right is better.</p>
        </div>
        <DotStrip
          title="Accuracy per dataset"
          legend={<NyxLegend focus={nightly ? "Nyx nightly" : "Nyx"} ring={nightly ? "Nyx release" : undefined} />}
          rows={all.datasets.map((d) => ({ ...row(d), marks: marks(d, (e) => e.value, (v) => v.toFixed(2)) }))}
          format={(v) => v.toFixed(2)}
        />
      </section>

      <section aria-labelledby="ov-time">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="ov-time" className="nx-h2">Scan time</h2>
          <p className="text-sm text-muted">Median time to scan each dataset, log scale. Further left is faster.</p>
        </div>
        <DotStrip
          title="Scan time per dataset"
          legend={<NyxLegend focus={nightly ? "Nyx nightly" : "Nyx"} ring={nightly ? "Nyx release" : undefined} />}
          scale="log"
          domain={[lo, hi]}
          ticks={decades}
          format={(v) => (v < 60 ? `${+v.toPrecision(2)} s` : `${Math.round(v / 60)} min`)}
          rows={all.datasets.map((d) => ({ ...row(d), marks: marks(d, (e) => e.seconds, (v) => fmtSeconds(v)) }))}
        />
      </section>
    </div>
  );
}
