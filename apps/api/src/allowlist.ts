/**
 * The demo allowlist is bundled at build time from data/demo/allowlist.json, which is
 * copied from getnyx/benchmarks. The same file pins the commits demo-scan.yml accepts,
 * so the API can never ask for a scan the workflow would refuse.
 */
import raw from "../../../data/demo/allowlist.json";
import { demoTarget, type DemoTarget } from "@getnyx/schemas";
import { z } from "zod";

const allowlistSchema = z.object({
  schema_version: z.literal("1"),
  limits: z.object({ max_findings: z.number().int(), scan_timeout_minutes: z.number().int() }).passthrough(),
  targets: z.array(demoTarget.extend({ description: z.string() })).min(1),
});

export const ALLOWLIST = allowlistSchema.parse(raw);

export function findTarget(id: string): (DemoTarget & { description: string }) | undefined {
  return ALLOWLIST.targets.find((t) => t.id === id);
}

export const PRESETS = [
  { id: "default" as const, title: "Default", description: "Nyx's default output: findings ranked and capped the way the CLI shows them." },
  { id: "full" as const, title: "Everything", description: "Adds --all, so low-severity findings past the display budget are kept too." },
];
