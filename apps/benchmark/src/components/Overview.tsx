/**
 * The dashboard's top: one sentence on where Nyx stands, then accuracy and
 * scan time per dataset, each as Nyx against the scanners it is measured
 * against. Nyx is the nightly build where it has run, else the release.
 */
import { fmtFactor, shortTitle, standing, type BenchmarkIndex, type DatasetStanding } from "@getnyx/benchmark-client";
import { CompareRows, fmtSeconds, type CompareGroup, type CompareLine } from "@getnyx/ui/react";

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length === 0 ? null : s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
};

function head(d: DatasetStanding): Pick<CompareGroup, "key" | "label" | "text" | "aside"> {
  const aside = [d.metric === "recall" ? "recall" : null, d.dataset.first_party ? "first-party" : null].filter(Boolean).join(", ");
  return {
    key: d.dataset.id,
    text: shortTitle(d.dataset),
    label: (
      <a className="no-underline hover:underline" href={`/datasets/${d.dataset.id}`}>
        {shortTitle(d.dataset)}
      </a>
    ),
    aside: aside || undefined,
  };
}

function accuracy(d: DatasetStanding): CompareGroup {
  const release = d.nyx.nyx === "nightly" ? d.entries.find((e) => e.nyx === "stable") : undefined;
  const lines: CompareLine[] = [
    { key: "nyx", name: d.nyx.nyx === "nightly" ? "Nyx nightly" : "Nyx", value: d.nyx.value, display: d.nyx.value?.toFixed(2) ?? "n/a", kind: "focus" },
  ];
  if (release) lines.push({ key: "rel", name: "Nyx release", value: release.value, display: release.value?.toFixed(2) ?? "n/a", kind: "ring" });
  if (d.best) lines.push({ key: "best", name: d.best.name, value: d.best.value, display: d.best.value?.toFixed(2) ?? "n/a", kind: "other" });
  return { ...head(d), lines, max: 1 };
}

function time(d: DatasetStanding): CompareGroup | null {
  const others = median(d.entries.filter((e) => !e.nyx && e.full && e.seconds).map((e) => e.seconds!));
  if (!d.nyx.seconds || others === null) return null;
  const lines: CompareLine[] = [
    { key: "nyx", name: d.nyx.nyx === "nightly" ? "Nyx nightly" : "Nyx", value: d.nyx.seconds, display: fmtSeconds(d.nyx.seconds), kind: "focus" },
    { key: "others", name: "Other scanners, median", value: others, display: fmtSeconds(others), kind: "other" },
  ];
  return { ...head(d), lines, max: Math.max(d.nyx.seconds, others) };
}

export default function Overview({ index }: { index: BenchmarkIndex }) {
  const s = standing(index);
  const all = standing(index, { firstParty: true });
  if (s.datasets.length === 0) return null;
  const who = s.channel === "nightly" ? "Nyx nightly" : "Nyx";
  const times = all.datasets.map(time).filter((g): g is CompareGroup => g !== null);
  return (
    <div className="grid gap-12">
      <p className="max-w-2xl text-lg text-fg" style={{ fontVariantNumeric: "tabular-nums" }}>
        {who} ranks first on <strong className="font-semibold text-accent">{s.first} of {s.datasets.length}</strong> independent datasets
        {s.speedup !== null && (
          <>
            {" "}and scans about <strong className="font-semibold text-accent">{fmtFactor(s.speedup)}</strong> {s.speedup < 1 ? "slower" : "faster"} than the median other scanner
          </>
        )}
        .
      </p>

      <section aria-labelledby="ov-acc">
        <h2 id="ov-acc" className="nx-h2">Accuracy</h2>
        <p className="mt-1 mb-5 text-sm text-muted">F1 per dataset, or recall where a dataset has no safe cases, against the best other scanner run on every case.</p>
        <CompareRows title="Accuracy per dataset" groups={all.datasets.map(accuracy)} />
      </section>

      <section aria-labelledby="ov-time">
        <h2 id="ov-time" className="nx-h2">Scan time</h2>
        <p className="mt-1 mb-5 text-sm text-muted">Median time per dataset. Shorter is faster.</p>
        <CompareRows title="Scan time per dataset" groups={times} />
      </section>
    </div>
  );
}
