import type { BenchmarkRun } from "@getnyx/benchmark-client";

/** Metadata for published benchmark results, not the upstream test corpus. */
export const RESULTS_CREATOR = {
  "@type": "Organization",
  "@id": "https://getnyx.io/#org",
  name: "GetNyx",
  url: "https://getnyx.io/",
} as const;

export function resultMetadata(base: string, dataset: BenchmarkRun["dataset"]) {
  return {
    "@type": "Dataset",
    creator: RESULTS_CREATOR,
    license: "https://spdx.org/licenses/GPL-3.0-or-later.html",
    isBasedOn: dataset.upstream || undefined,
    includedInDataCatalog: { "@id": `${base}/#catalog` },
    measurementTechnique: `${base}/methodology`,
    variableMeasured: [
      ...(dataset.safe === 0 ? ["Recall"] : ["Precision", "Recall", "F1", "False-positive rate"]),
      "Median scan time", "Peak memory",
    ],
  };
}

export function benchmarkResultDataset(base: string, dataset: BenchmarkRun["dataset"], latest: string) {
  const url = `${base}/datasets/${dataset.id}`;
  const metric = dataset.safe === 0 ? "Recall" : "F1";
  return {
    ...resultMetadata(base, dataset),
    "@id": `${url}#dataset`,
    identifier: dataset.id,
    name: `${dataset.title} benchmark results`,
    description: `${metric} scores, scan time and peak memory by scanner and build on ${dataset.title} (${dataset.case_count} cases).`,
    dateModified: latest,
    url,
  };
}
