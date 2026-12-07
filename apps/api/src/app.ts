import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import type { Env } from "./env";
import { allowedOrigins } from "./env";
import { ApiError, errorBody } from "./http";
import { scans } from "./routes/scans";
import { internal } from "./routes/internal";
import { benchmarks } from "./routes/benchmarks";
import { contact } from "./routes/contact";

export type AppEnv = { Bindings: Env; Variables: { fetch: typeof fetch } };

/** Build the app. `fetcher` is injectable so tests never reach GitHub or Turnstile. */
export function createApp(fetcher: typeof fetch = (...a) => fetch(...a)) {
  const app = new Hono<AppEnv>();
  app.use("*", async (c, next) => {
    c.set("fetch", fetcher);
    await next();
  });
  app.use("*", secureHeaders({ crossOriginResourcePolicy: "cross-origin", xFrameOptions: "DENY", referrerPolicy: "no-referrer" }));
  app.use("/api/*", (c, next) =>
    cors({
      origin: (o) => (allowedOrigins(c.env).includes(o) ? o : null),
      allowMethods: ["GET", "POST", "OPTIONS"],
      allowHeaders: ["content-type", "idempotency-key", "authorization", "last-event-id"],
      maxAge: 600,
    })(c, next),
  );

  app.get("/api/health", (c) => c.json({ ok: true, environment: c.env.ENVIRONMENT }));
  app.route("/api", scans);
  app.route("/api", benchmarks);
  app.route("/api", contact);
  app.route("/internal", internal);

  app.notFound((c) => c.json(errorBody("not_found", "Not found."), 404));
  app.onError((err, c) => {
    if (err instanceof ApiError) return c.json(errorBody(err.code, err.message), err.status as 400, err.headers);
    console.error("unhandled", err instanceof Error ? err.message : "unknown");
    return c.json(errorBody("internal", "Something went wrong."), 500);
  });
  return app;
}
