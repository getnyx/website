/**
 * Browser client for the GetNyx demo API. Every response is validated against
 * the shared schemas; anything unexpected is an error, never a guess.
 */
import { z } from "zod";
import { apiError, demoConfig, demoResult, scanJob, type DemoConfig, type DemoResult, type ScanJob, TERMINAL } from "@getnyx/schemas";

export type { DemoConfig, DemoResult, ScanJob };
export { TERMINAL };

export class ScanApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfter: number | null = null,
  ) {
    super(message);
    this.name = "ScanApiError";
  }
}

export const jobEvent = z.object({ seq: z.number().int(), status: z.string(), detail: z.string().nullable(), at: z.string() });
export type JobEvent = z.infer<typeof jobEvent>;

type Fetch = typeof fetch;

export function createScanClient(base: string, fetcher: Fetch = (...a) => fetch(...a)) {
  const root = base.replace(/\/$/, "");

  async function call<T>(path: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await fetcher(`${root}${path}`, { ...init, headers: { accept: "application/json", ...(init?.headers ?? {}) } });
    } catch {
      throw new ScanApiError(0, "network", "The demo service could not be reached.");
    }
    const text = await res.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      throw new ScanApiError(res.status, "bad_response", "The demo service sent an unreadable response.");
    }
    if (!res.ok) {
      const e = apiError.safeParse(body);
      const retry = Number(res.headers.get("retry-after"));
      throw new ScanApiError(res.status, e.success ? e.data.error.code : "http_error", e.success ? e.data.error.message : `Request failed (HTTP ${res.status}).`, Number.isFinite(retry) && retry > 0 ? retry : null);
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new ScanApiError(res.status, "bad_response", "The demo service sent a response this page does not understand.");
    return parsed.data;
  }

  const jobEnvelope = z.object({ job: scanJob });

  return {
    config: () => call("/api/demo/config", demoConfig),
    start: (req: { target: string; preset: "default" | "full"; turnstileToken?: string; adminToken?: string; idempotencyKey: string }) =>
      call("/api/scans", jobEnvelope, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": req.idempotencyKey,
          ...(req.adminToken ? { authorization: `Bearer ${req.adminToken}` } : {}),
        },
        body: JSON.stringify({ target: req.target, preset: req.preset, ...(req.turnstileToken ? { turnstile_token: req.turnstileToken } : {}) }),
      }).then((r) => r.job),
    job: (id: string) => call(`/api/scans/${encodeURIComponent(id)}`, jobEnvelope).then((r) => r.job),
    results: (id: string) => call(`/api/scans/${encodeURIComponent(id)}/results`, demoResult),
    eventsUrl: (id: string) => `${root}/api/scans/${encodeURIComponent(id)}/events`,
  };
}

export type ScanClient = ReturnType<typeof createScanClient>;

/**
 * Follow a job's recorded status changes over server-sent events. Reconnects are
 * handled by EventSource (it resends Last-Event-ID). Resolves with the final job.
 */
export function followJob(
  client: ScanClient,
  id: string,
  onEvent: (e: JobEvent) => void,
  opts: { EventSourceImpl?: typeof EventSource; signal?: AbortSignal } = {},
): Promise<ScanJob> {
  const ES = opts.EventSourceImpl ?? EventSource;
  return new Promise((resolve, reject) => {
    const seen = new Set<number>();
    const es = new ES(client.eventsUrl(id));
    let done = false;
    const finish = async () => {
      if (done) return;
      done = true;
      es.close();
      try {
        resolve(await client.job(id));
      } catch (e) {
        reject(e);
      }
    };
    es.addEventListener("status", (msg) => {
      const parsed = jobEvent.safeParse(JSON.parse((msg as MessageEvent<string>).data));
      if (!parsed.success || seen.has(parsed.data.seq)) return;
      seen.add(parsed.data.seq);
      onEvent(parsed.data);
    });
    es.addEventListener("end", () => void finish());
    opts.signal?.addEventListener("abort", () => {
      done = true;
      es.close();
      reject(new DOMException("aborted", "AbortError"));
    });
    // The server closes each stream after about a minute; EventSource reconnects
    // on its own. If the job finished between streams, the next stream ends at once.
  });
}

export function newIdempotencyKey(): string {
  return crypto.randomUUID().replace(/-/g, "");
}
