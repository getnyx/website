import type { Env } from "../env";
import { FixtureProvider } from "./fixture";
import { GitHubActionsProvider } from "./github";
import type { ScanProvider } from "./types";

export function providerFor(env: Env, fetcher: typeof fetch = fetch): ScanProvider {
  if (env.DEMO_PROVIDER === "fixture") return new FixtureProvider(env);
  return new GitHubActionsProvider(env, fetcher);
}
export type { ScanProvider, Observation } from "./types";
