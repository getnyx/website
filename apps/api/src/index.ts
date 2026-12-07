import { createApp } from "./app";
import type { Env } from "./env";
import { openJobs } from "./jobs";
import { syncJob } from "./sync";
import { cleanup } from "./ratelimit";

const app = createApp();

export default {
  fetch: app.fetch,
  /** Every 5 minutes: reconcile open jobs with the provider and expire old data. */
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      (async () => {
        for (const job of await openJobs(env.DB)) await syncJob(env, job, fetch, true);
        await cleanup(env.DB);
        const day = 86_400_000;
        const iso = (ms: number) => new Date(Date.now() - ms).toISOString();
        await env.DB.batch([
          env.DB.prepare("DELETE FROM idempotency WHERE created_at < ?1").bind(iso(day)),
          env.DB.prepare("DELETE FROM deliveries WHERE received_at < ?1").bind(iso(30 * day)),
          env.DB.prepare("DELETE FROM contact_requests WHERE created_at < ?1").bind(iso(365 * day)),
        ]);
      })(),
    );
  },
} satisfies ExportedHandler<Env>;
