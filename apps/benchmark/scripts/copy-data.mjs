// Copy the validated benchmark bundles into public/data so every run, case list
// and raw findings file has a permanent download URL next to its page.
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const src = process.env.BENCHMARK_RESULTS_DIR || new URL("../../../data/benchmarks", import.meta.url).pathname;
const dst = new URL("../public/data", import.meta.url).pathname;
if (!existsSync(join(src, "index.json"))) throw new Error(`no benchmark data at ${src}: run pnpm sync:benchmarks`);
rmSync(dst, { recursive: true, force: true });
mkdirSync(dst, { recursive: true });
cpSync(join(src, "index.json"), join(dst, "index.json"));
cpSync(join(src, "runs"), join(dst, "runs"), { recursive: true });
console.log(`copied benchmark data from ${src}`);
