/** Formatting shared by the benchmark and demo apps. Undefined values are "n/a", never 0. */
export const fmtRate = (v: number | null | undefined, digits = 3) => (v === null || v === undefined ? "n/a" : v.toFixed(digits));
export const fmtPct = (v: number | null | undefined, digits = 1) => (v === null || v === undefined ? "n/a" : `${(v * 100).toFixed(digits)}%`);
export const fmtSeconds = (v: number | null | undefined) =>
  v === null || v === undefined ? "n/a" : v < 10 ? `${v.toFixed(2)} s` : v < 120 ? `${v.toFixed(1)} s` : `${(v / 60).toFixed(1)} min`;
export const fmtBytes = (v: number | null | undefined) => {
  if (v === null || v === undefined) return "n/a";
  const mib = v / (1024 * 1024);
  return mib < 1024 ? `${mib.toFixed(0)} MiB` : `${(mib / 1024).toFixed(2)} GiB`;
};
export const fmtInt = (v: number | null | undefined) => (v === null || v === undefined ? "n/a" : v.toLocaleString("en-US"));
export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
export const shortSha = (sha: string | null | undefined) => (sha ? sha.slice(0, 7) : "n/a");
