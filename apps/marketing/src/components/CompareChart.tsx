/**
 * Interactive scanner comparison. The server renders the default view, so the
 * chart and its values are present without JavaScript; the controls only switch
 * which published run and metric are drawn.
 */
import { useId, useState } from "react";
import { BarChart, fmtRate } from "@getnyx/ui/react";

export type CompareRun = {
  run_id: string;
  dataset: string;
  first_party: boolean;
  scanners: { name: string; version: string; metrics: Record<"precision" | "recall" | "f1" | "fpr", number | null> }[];
};

const METRICS = [
  { key: "f1", label: "F1 (higher is better)" },
  { key: "precision", label: "Precision (higher is better)" },
  { key: "recall", label: "Recall (higher is better)" },
  { key: "fpr", label: "False-positive rate (lower is better)" },
] as const;

export function CompareChart({ runs }: { runs: CompareRun[] }) {
  const [runIdx, setRunIdx] = useState(0);
  const [metric, setMetric] = useState<(typeof METRICS)[number]["key"]>("f1");
  const id = useId();
  const run = runs[runIdx];
  if (!run) return <p className="text-muted">No published benchmark runs yet.</p>;
  const label = METRICS.find((m) => m.key === metric)!.label;
  return (
    <div className="nx-panel p-5">
      <div className="flex flex-wrap gap-4">
        <div className="nx-field">
          <label className="nx-label" htmlFor={`${id}-ds`}>Dataset</label>
          <select id={`${id}-ds`} className="nx-select" value={runIdx} onChange={(e) => setRunIdx(Number(e.target.value))}>
            {runs.map((r, i) => (
              <option key={r.run_id} value={i}>{r.dataset}{r.first_party ? " (first-party)" : ""}</option>
            ))}
          </select>
        </div>
        <div className="nx-field">
          <label className="nx-label" htmlFor={`${id}-m`}>Metric</label>
          <select id={`${id}-m`} className="nx-select" value={metric} onChange={(e) => setMetric(e.target.value as typeof metric)}>
            {METRICS.map((m) => (
              <option key={m.key} value={m.key}>{m.label}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="mt-5" aria-live="polite">
        <BarChart
          title={`${label} on ${run.dataset}`}
          description={`Run ${run.run_id}`}
          format={(v) => fmtRate(v)}
          bars={run.scanners.map((s, i) => ({ label: `${s.name} ${s.version}`, value: s.metrics[metric], series: i }))}
        />
      </div>
    </div>
  );
}
