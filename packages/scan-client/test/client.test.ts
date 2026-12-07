import { describe, expect, it } from "vitest";
import { createScanClient, followJob, ScanApiError, type JobEvent } from "../src";

const job = {
  id: "0f8fad5b-d9cb-469f-a165-70867728950e",
  target: "juice-shop",
  repository: "juice-shop/juice-shop",
  commit: "bbcf269708853b5b0456566e66f812e9104117cc",
  preset: "default",
  scanner_version: "0.9.0",
  config_digest: "sha256:x",
  provider: "github-actions",
  status: "dispatched",
  source: "live",
  provider_run_url: null,
  error: null,
  created_at: "2026-12-07T00:00:00.000Z",
  started_at: null,
  completed_at: null,
  updated_at: "2026-12-07T00:00:00.000Z",
};

const respond = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  (async () => new Response(JSON.stringify(body), { status, headers })) as unknown as typeof fetch;

describe("scan client", () => {
  it("sends the idempotency key and admin token, and validates the job", async () => {
    let seen: RequestInit | undefined;
    const c = createScanClient("https://api.example/", (async (_u: string, init: RequestInit) => {
      seen = init;
      return new Response(JSON.stringify({ job }), { status: 202 });
    }) as unknown as typeof fetch);
    const j = await c.start({ target: "juice-shop", preset: "default", adminToken: "t", idempotencyKey: "abcdefgh12" });
    expect(j.id).toBe(job.id);
    const h = seen!.headers as Record<string, string>;
    expect(h["idempotency-key"]).toBe("abcdefgh12");
    expect(h.authorization).toBe("Bearer t");
    expect(JSON.parse(seen!.body as string)).toEqual({ target: "juice-shop", preset: "default" });
  });

  it("surfaces API errors with code, message and retry-after", async () => {
    const c = createScanClient("https://api.example", respond(429, { error: { code: "rate_limited", message: "Too many." } }, { "retry-after": "120" }));
    const e = await c.config().catch((x) => x);
    expect(e).toBeInstanceOf(ScanApiError);
    expect(e.code).toBe("rate_limited");
    expect(e.retryAfter).toBe(120);
  });

  it("rejects responses that do not match the schema", async () => {
    const c = createScanClient("https://api.example", respond(200, { job: { ...job, status: "almost-done" } }));
    await expect(c.job(job.id)).rejects.toMatchObject({ code: "bad_response" });
  });

  it("reports network failures plainly", async () => {
    const c = createScanClient("https://api.example", (async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch);
    await expect(c.config()).rejects.toMatchObject({ code: "network" });
  });

  it("follows recorded events once each and resolves with the final job", async () => {
    const listeners: Record<string, ((m: { data: string }) => void)[]> = {};
    class FakeES {
      constructor(readonly url: string) {
        queueMicrotask(() => {
          const send = (type: string, data: unknown) => listeners[type]?.forEach((l) => l({ data: JSON.stringify(data) }));
          send("status", { seq: 1, status: "queued", detail: null, at: "t1" });
          send("status", { seq: 1, status: "queued", detail: null, at: "t1" });
          send("status", { seq: 2, status: "succeeded", detail: "signed result received", at: "t2" });
          send("end", { status: "succeeded" });
        });
      }
      addEventListener(type: string, l: (m: { data: string }) => void) {
        (listeners[type] ??= []).push(l);
      }
      close() {}
    }
    const c = createScanClient("https://api.example", respond(200, { job: { ...job, status: "succeeded" } }));
    const events: JobEvent[] = [];
    const final = await followJob(c, job.id, (e) => events.push(e), { EventSourceImpl: FakeES as unknown as typeof EventSource });
    expect(events.map((e) => e.status)).toEqual(["queued", "succeeded"]);
    expect(final.status).toBe("succeeded");
  });
});
