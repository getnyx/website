/**
 * Live scan panel. It shows only what the API reports: the kill-switch state,
 * then the job's recorded status changes. Nothing here estimates progress.
 */
import { useEffect, useRef, useState } from "react";
import { createScanClient, followJob, newIdempotencyKey, ScanApiError, TERMINAL, type DemoConfig, type DemoResult, type JobEvent, type ScanJob } from "@getnyx/scan-client";
import { StatusIndicator, type StatusTone } from "@getnyx/ui/react";

type Props = { api: string; target: { id: string; title: string }; onResult: (r: DemoResult, job: ScanJob) => void };

declare global {
  interface Window {
    turnstile?: { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id?: string) => void; remove: (id: string) => void };
  }
}

const STATUS_TEXT: Record<string, string> = {
  queued: "Queued",
  dispatched: "Sent to GitHub Actions",
  running: "Running on GitHub Actions",
  succeeded: "Finished",
  failed: "Failed",
  cancelled: "Cancelled",
  timed_out: "Timed out",
};
const TONE: Record<string, StatusTone> = { queued: "pending", dispatched: "pending", running: "pending", succeeded: "ok", failed: "error", cancelled: "warn", timed_out: "error" };

function loadTurnstile(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("turnstile"));
    document.head.appendChild(s);
  });
}

export function LiveScan({ api, target, onResult }: Props) {
  const client = useRef(createScanClient(api)).current;
  const [config, setConfig] = useState<DemoConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [preset, setPreset] = useState<"default" | "full">("default");
  const [token, setToken] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState("");
  const [job, setJob] = useState<ScanJob | null>(null);
  const [events, setEvents] = useState<JobEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const widget = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    client.config().then(setConfig, (e: unknown) => setConfigError(e instanceof ScanApiError ? e.message : "The demo service could not be reached."));
    return () => abort.current?.abort();
  }, [client]);

  // Resume a job from the address (?job=...), so a live result has a permalink.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("job");
    if (id && /^[0-9a-f-]{36}$/.test(id)) void track(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (config?.live_scans !== "public" || !config.turnstile_site_key || !widget.current) return;
    let cancelled = false;
    loadTurnstile()
      .then(() => {
        if (cancelled || !widget.current || !window.turnstile) return;
        widgetId.current = window.turnstile.render(widget.current, {
          sitekey: config.turnstile_site_key,
          action: "demo-scan",
          callback: (t: string) => setToken(t),
          "expired-callback": () => setToken(null),
          "error-callback": () => setToken(null),
        });
      })
      .catch(() => setError("The spam check could not load. Live scans need it."));
    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
    };
  }, [config]);

  async function finish(j: ScanJob) {
    setJob(j);
    if (j.status !== "succeeded") return;
    try {
      onResult(await client.results(j.id), j);
    } catch (e) {
      setError(e instanceof ScanApiError ? e.message : "The result could not be loaded.");
    }
  }

  async function track(id: string) {
    setBusy(true);
    setError(null);
    try {
      const j = await client.job(id);
      if (j.target !== target.id) {
        window.location.assign(`/targets/${encodeURIComponent(j.target)}?job=${encodeURIComponent(j.id)}`);
        return;
      }
      setJob(j);
      const url = new URL(window.location.href);
      url.searchParams.set("job", j.id);
      window.history.replaceState(null, "", url);
      if (TERMINAL.has(j.status)) {
        setEvents([]);
        await finish(j);
        return;
      }
      abort.current?.abort();
      abort.current = new AbortController();
      const final = await followJob(client, id, (e) => setEvents((xs) => [...xs, e]), { signal: abort.current.signal });
      await finish(final);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setError(e instanceof ScanApiError ? e.message : "Lost contact with the demo service. Reload to check the scan again.");
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    setBusy(true);
    setError(null);
    setEvents([]);
    try {
      const j = await client.start({
        target: target.id,
        preset,
        turnstileToken: token ?? undefined,
        adminToken: adminToken || undefined,
        idempotencyKey: newIdempotencyKey(),
      });
      setBusy(false);
      await track(j.id);
    } catch (e) {
      setBusy(false);
      setError(e instanceof ScanApiError ? (e.retryAfter ? `${e.message} (try again in about ${Math.ceil(e.retryAfter / 60)} min)` : e.message) : "The scan could not be started.");
      if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
      setToken(null);
    }
  }

  const mode = config?.live_scans;
  return (
    <section className="nx-panel p-5" aria-labelledby="live-title">
      <h2 id="live-title" className="text-lg font-semibold">
        Live scan
      </h2>
      {!config && !configError && <p className="text-muted mt-2 text-sm">Checking whether live scans are available…</p>}
      {configError && <p className="text-muted mt-2 text-sm">Live scan status is unavailable right now ({configError}). The preloaded results below still work.</p>}
      {mode === "disabled" && (
        <p className="text-fg-2 mt-2 text-sm">
          <StatusIndicator tone="neutral">Live scans are off.</StatusIndicator> {config?.reason}
        </p>
      )}
      {(mode === "public" || mode === "authorized-only") && !job && (
        <form
          className="mt-3 grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
        >
          <p className="text-fg-2 text-sm">
            Runs Nyx on {target.title} at the pinned commit, in a GitHub Actions job of the public getnyx/benchmarks repository. If an identical scan ran recently, its result is reused.
          </p>
          <label className="text-sm">
            <span className="nx-label">Output</span>
            <select className="nx-field" value={preset} onChange={(e) => setPreset(e.target.value as "default" | "full")}>
              {config!.presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}: {p.description}
                </option>
              ))}
            </select>
          </label>
          {mode === "authorized-only" && (
            <div className="text-sm">
              <label htmlFor="admin-token" className="nx-label">
                Maintainer token
              </label>
              <input id="admin-token" className="nx-field" type="password" autoComplete="off" aria-describedby="admin-token-hint" value={adminToken} onChange={(e) => setAdminToken(e.target.value)} />
              <p id="admin-token-hint" className="nx-hint">
                Live scans are limited to maintainers right now. The token is sent once with this request and not stored.
              </p>
            </div>
          )}
          {mode === "public" && <div ref={widget} />}
          <div>
            <button className="nx-btn nx-btn-primary" type="submit" disabled={busy || (mode === "public" ? !token : !adminToken)}>
              {busy ? "Starting…" : "Start scan"}
            </button>
          </div>
        </form>
      )}
      {job && (
        <div className="mt-3 text-sm" aria-live="polite">
          <p>
            <StatusIndicator tone={TONE[job.status] ?? "neutral"} pulse={!TERMINAL.has(job.status)}>
              {STATUS_TEXT[job.status] ?? job.status}
            </StatusIndicator>
            {job.source === "cached" && " An identical scan finished recently, so its result is shown instead of running again."}
          </p>
          {job.provider_run_url && (
            <p className="mt-1">
              <a className="nx-link" href={job.provider_run_url} rel="noopener">
                Open the GitHub Actions run
              </a>
            </p>
          )}
          {events.length > 0 && (
            <ol className="text-muted mt-2 grid gap-1">
              {events.map((e) => (
                <li key={e.seq}>
                  <time dateTime={e.at}>{new Date(e.at).toLocaleTimeString()}</time>: {STATUS_TEXT[e.status] ?? e.status}
                  {e.detail && ` (${e.detail})`}
                </li>
              ))}
            </ol>
          )}
          {job.error && <p className="text-high mt-2">{job.error}</p>}
          {TERMINAL.has(job.status) && (
            <button
              type="button"
              className="nx-btn nx-btn-secondary nx-btn-sm mt-3"
              onClick={() => {
                setJob(null);
                setEvents([]);
                const url = new URL(window.location.href);
                url.searchParams.delete("job");
                window.history.replaceState(null, "", url);
              }}
            >
              Close
            </button>
          )}
        </div>
      )}
      {error && (
        <p className="text-high mt-2 text-sm" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
