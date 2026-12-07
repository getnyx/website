/**
 * Development-only provider. It runs no scan: it completes the job at once with
 * the committed preloaded result for the target, labelled as a fixture, so the
 * demo UI can be developed without GitHub credentials. Refused outside development.
 */
import type { Env } from "../env";
import type { JobRow } from "../jobs";
import type { Observation, ScanProvider } from "./types";

export class FixtureProvider implements ScanProvider {
  readonly name = "fixture";
  constructor(env: Env) {
    if (env.ENVIRONMENT !== "development") throw new Error("the fixture provider only runs in development");
  }
  async dispatch(_job: JobRow): Promise<void> {}
  async observe(_job: JobRow): Promise<Observation | null> {
    return null;
  }
}
