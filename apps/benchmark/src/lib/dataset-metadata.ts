/** Metadata for published benchmark results, not the upstream test corpus. */
export const RESULTS_CREATOR = {
  "@type": "Organization",
  "@id": "https://getnyx.io/#org",
  name: "GetNyx",
  url: "https://getnyx.io/",
} as const;

export const RESULTS_LICENSE = "https://spdx.org/licenses/GPL-3.0-or-later.html";

export function benchmarkResultDataset(base: string, dataset: { id: string; title: string }) {
  return {
    "@type": "Dataset",
    name: `${dataset.title} benchmark results`,
    description: `Published static analysis benchmark results for ${dataset.title}, including precision, recall, F1 and false-positive rate by scanner and release.`,
    url: `${base}/datasets/${dataset.id}`,
    creator: RESULTS_CREATOR,
    license: RESULTS_LICENSE,
  };
}
