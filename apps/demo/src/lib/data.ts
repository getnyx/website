/** Build-time access to the demo allowlist and committed preloaded results. */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { demoResult, demoTarget, type DemoResult } from "@getnyx/schemas";
import { z } from "zod";

// Resolved from the working directory: import.meta.url moves when Astro bundles this file.
function dataDir(): string {
  let cur = process.cwd();
  for (let i = 0; i < 4; i++) {
    const p = path.join(cur, "data/demo");
    if (existsSync(path.join(p, "allowlist.json"))) return p;
    cur = path.dirname(cur);
  }
  throw new Error("data/demo not found: run pnpm sync:demo");
}
const read = (f: string) => JSON.parse(readFileSync(path.join(dataDir(), f), "utf8"));
const allowlist = z.object({ targets: z.array(demoTarget.extend({ description: z.string() })) });

export const targets = () => allowlist.parse(read("allowlist.json")).targets;

export function preloaded(id: string): DemoResult {
  const r = demoResult.parse(read(`${id}.json`));
  const t = targets().find((x) => x.id === id);
  if (!t || r.target.id !== id || r.target.commit !== t.commit) throw new Error(`preloaded result for ${id} does not match the allowlist`);
  return r;
}
