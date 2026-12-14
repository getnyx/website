/** Commands that re-run one benchmark from getnyx/benchmarks at the harness commit a run records. */
import type { BenchmarkRun } from "@getnyx/benchmark-client";
import { GITHUB } from "@getnyx/config";

export function reproduceCommands(run: BenchmarkRun): string {
  const ids = run.scanners.map((s) => s.id);
  // Only scanners whose rules live in their own repository (OpenGrep, Semgrep)
  // need a ruleset fetched; the others carry their rules built in.
  const rulesets = run.scanners
    .filter((s) => String(s.ruleset.source ?? "").startsWith("https://"))
    .map((s) => s.id);
  const owaspJava = run.dataset.id === "owasp-java";
  const snykJava = run.dataset.id === "snyk-vulnbench" && run.scanners.some((s) =>
    Array.isArray(s.config?.java_bytecode_suites) && s.config.java_bytecode_suites.length > 0);
  const atom = run.scanners.find((s) => s.id === "atom" && typeof s.config?.reachables === "string");
  const atomParsers = atom && run.dataset.languages.some((language) => ["javascript", "typescript", "php", "ruby"].includes(language));
  const atomJava = atom && run.dataset.languages.includes("java");
  const lines = [
    `git clone ${GITHUB.benchmarks}.git && cd benchmarks`,
    run.harness.commit ? `git checkout ${run.harness.commit}` : "# this run did not record a harness commit; use the newest main",
    `scripts/fetch-dataset.sh dataset ${run.dataset.id} .work/dataset`,
    ...rulesets.map((id) => `scripts/fetch-dataset.sh ruleset ${id} .work/rules/${id}`),
    ...(owaspJava ? ["scripts/build-java-bytecode.sh .work/dataset .work/bytecode"] : []),
    ...(snykJava ? ["scripts/build-snyk-java-bytecode.sh .work/dataset .work/snyk-bytecode"] : []),
    ...(atomParsers ? [
      "npm ci --prefix manifests/atom-parsetools --ignore-scripts --no-audit --no-fund",
      'export NYXBENCH_ATOM_PARSETOOLS_BIN="$PWD/manifests/atom-parsetools/node_modules/.bin"',
      'export NYXBENCH_ATOM_PARSETOOLS_LOCK_SHA256="sha256:$(sha256sum manifests/atom-parsetools/package-lock.json | cut -d \' \' -f1)"',
    ] : []),
    ...(atomJava ? ["export NYXBENCH_ATOM_JAVA_HOME=/path/to/jdk-25"] : []),
    [
      `python3 -m nyxbench run --dataset ${run.dataset.id} --dataset-root .work/dataset`,
      `  --channel ${run.channel} --scanners ${ids.join(",")}`,
      ...rulesets.map((id) => `  --ruleset ${id}=.work/rules/${id}`),
      ...(owaspJava ? ["  --bytecode .work/bytecode"] : []),
      ...(snykJava ? [
        "  --suite-bytecode vulnbench/app-project-coffeeshop=.work/snyk-bytecode/app-project-coffeeshop",
        "  --suite-bytecode vulnbench/app-project-vinyl-marketplace=.work/snyk-bytecode/app-project-vinyl-marketplace",
      ] : []),
      `  --threads ${run.measurement.threads} --repeats ${run.measurement.repeats}`,
    ].join(" \\\n"),
    "python3 -m nyxbench validate results/runs/<new run id>",
  ];
  return lines.join("\n");
}
