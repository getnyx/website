import type { JobStatus } from "@getnyx/schemas";
import type { JobRow } from "../jobs";

/** What a provider observed about a job's run. Only real observations; never estimates. */
export type Observation = {
  status: Extract<JobStatus, "dispatched" | "running" | "succeeded" | "failed" | "cancelled">;
  runId?: string;
  runUrl?: string;
  detail?: string;
  /** The run finished successfully; its results still have to be collected. */
  finished?: boolean;
};

export interface ScanProvider {
  readonly name: string;
  /** Start the scan. Throws if the provider refused it. Returns the run's id when the provider reports it at once. */
  dispatch(job: JobRow): Promise<{ runId: string; runUrl: string } | void>;
  /** Look up the run for a job, or null if the provider has not created it yet. */
  observe(job: JobRow): Promise<Observation | null>;
}
