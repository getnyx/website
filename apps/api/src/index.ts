import { createApp } from "./app";
import { limits, type Env } from "./env";
import { openJobs } from "./jobs";
import { syncJob } from "./sync";
import { cleanup } from "./ratelimit";
import { pruneSnapshots } from "./snapshot";

const app = createApp();

export default {
  fetch: app.fetch,
  /**
   * Every 5 minutes: reconcile open jobs with the provider and expire old data.
   * A few jobs per run, so each run stays inside the free plan's 50 database
   * queries; status polls from the demo page sync the rest.
   */
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      (async () => {
        for (const job of (await openJobs(env.DB)).slice(0, 3)) await syncJob(env, job, fetch, true);
        await cleanup(env.DB);
        const day = 86_400_000;
        const iso = (ms: number) => new Date(Date.now() - ms).toISOString();
        await env.DB.batch([
          env.DB.prepare("DELETE FROM idempotency WHERE created_at < ?1").bind(iso(day)),
          env.DB.prepare("DELETE FROM deliveries WHERE received_at < ?1").bind(iso(30 * day)),
        ]);
        await pruneSnapshots(env.DB, iso(limits(env).snapshotDays * day));
      })(),
    );
  },
} satisfies ExportedHandler<Env>;
