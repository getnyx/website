#!/usr/bin/env node
/**
 * Local development only: scans the repository you picked on the demo, on your
 * own machine, so the local demo shows that scan and not whatever `nyx serve`
 * happened to be running.
 *
 * The demo worker (wrangler dev --env dev) calls POST /prepare with the scan's
 * repository and commit each time its "Opening the scan" page polls. The first
 * call for a new repository and commit:
 *
 *   1. downloads that commit's tarball from codeload.github.com (public
 *      repositories only, no token) into ~/.cache/getnyx-demo-dev,
 *   2. restarts `nyx serve` on it, on port 9750,
 *   3. starts a deep scan with dynamic verification off, the same request the
 *      production scan sends (getnyx/benchmarks scripts/demo_serve_scan.py).
 *
 * The page opens Nyx as soon as the scan has started, so you watch it run.
 * Picking the same repository and commit again shows the same `nyx serve`
 * without scanning again.
 *
 *   pnpm dev:scanner                       # nyx on PATH
 *   NYX_BIN=../nyx/target/release/nyx pnpm dev:scanner
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const LISTEN = Number(process.env.DEV_SCANNER_PORT ?? 8790);
const SERVE_PORT = Number(process.env.NYX_SERVE_PORT ?? 9750);
const NYX = process.env.NYX_BIN ?? "nyx";
const CACHE = process.env.DEMO_DEV_CACHE ?? join(homedir(), ".cache", "getnyx-demo-dev");
const SERVE = `http://127.0.0.1:${SERVE_PORT}`;

const REPO_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
const COMMIT_RE = /^[0-9a-f]{40}$/;

/** What is being served now: { key, state: "preparing" | "ready" | "failed", step, error }. */
let current = null;
/** The `nyx serve` this script started. */
let child = null;

const checkoutName = (repository) => repository.split("/")[1].replace(/[^A-Za-z0-9._-]/g, "-").replace(/^\.+/, "") || "repo";

async function health() {
  try {
    const r = await fetch(`${SERVE}/api/health`, { signal: AbortSignal.timeout(2000) });
    return r.ok;
  } catch {
    return false;
  }
}

async function download(repository, commit, dest) {
  if (existsSync(join(dest, ".getnyx-complete"))) return;
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  const res = await fetch(`https://codeload.github.com/${repository}/tar.gz/${commit}`);
  if (!res.ok || !res.body) throw new Error(`GitHub answered HTTP ${res.status} for the tarball of ${repository}@${commit.slice(0, 7)}`);
  const tar = spawn("tar", ["-xz", "--strip-components=1", "--no-same-owner", "-C", dest], { stdio: ["pipe", "ignore", "inherit"] });
  const done = new Promise((ok, fail) => tar.on("close", (code) => (code === 0 ? ok() : fail(new Error(`tar exited with code ${code}`)))));
  await pipeline(Readable.fromWeb(res.body), tar.stdin);
  await done;
  writeFileSync(join(dest, ".getnyx-complete"), "");
}

async function stopServe() {
  if (!child) return;
  const proc = child;
  child = null;
  proc.kill("SIGTERM");
  await new Promise((ok) => {
    const t = setTimeout(() => {
      proc.kill("SIGKILL");
      ok();
    }, 10_000);
    proc.once("exit", () => {
      clearTimeout(t);
      ok();
    });
  });
}

async function startServe(dir) {
  await stopServe();
  if (await health()) {
    throw new Error(`another nyx serve is already on port ${SERVE_PORT}. Stop it, so this script can run its own there.`);
  }
  child = spawn(NYX, ["serve", dir, "--port", String(SERVE_PORT), "--no-browser"], { stdio: ["ignore", "inherit", "inherit"] });
  const proc = child;
  const exited = new Promise((ok) => proc.once("exit", (code) => ok(code)));
  proc.once("error", (e) => console.error(`could not run ${NYX}: ${e.message}`));
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const code = await Promise.race([exited, new Promise((ok) => setTimeout(() => ok(undefined), 300))]);
    if (code !== undefined) throw new Error(`nyx serve exited with code ${code}. Is NYX_BIN (${NYX}) right?`);
    if (await health()) return;
  }
  throw new Error("nyx serve did not come up within a minute");
}

async function startDeepScan() {
  const session = await (await fetch(`${SERVE}/api/session`)).json();
  const res = await fetch(`${SERVE}/api/scans`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-nyx-csrf": session.csrf_token },
    body: JSON.stringify({ verify: false, engine_profile: "deep" }),
  });
  if (!res.ok) throw new Error(`nyx serve refused the scan: HTTP ${res.status} ${await res.text()}`);
}

async function prepare(repository, commit) {
  const job = current;
  const dir = join(CACHE, `${repository.replace("/", "__")}@${commit.slice(0, 12)}`, checkoutName(repository));
  try {
    job.step = `Downloading ${repository} at ${commit.slice(0, 7)}.`;
    await download(repository, commit, dir);
    job.step = "Starting nyx serve on it.";
    await startServe(dir);
    job.step = "Starting a deep scan.";
    await startDeepScan();
    job.state = "ready";
    console.log(`serving ${repository}@${commit.slice(0, 7)} from ${dir}; deep scan started`);
  } catch (e) {
    job.state = "failed";
    job.error = e instanceof Error ? e.message : String(e);
    console.error(`${repository}@${commit.slice(0, 7)}: ${job.error}`);
  }
}

function answer(res, status, body) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

const server = createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/prepare") return answer(res, 404, { error: "POST /prepare only" });
  let raw = "";
  for await (const chunk of req) raw += chunk;
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return answer(res, 400, { error: "not JSON" });
  }
  const { repository, commit } = body ?? {};
  if (typeof repository !== "string" || !REPO_RE.test(repository) || typeof commit !== "string" || !COMMIT_RE.test(commit)) {
    return answer(res, 400, { error: "need repository (owner/name) and a 40-character commit" });
  }
  const key = `${repository}@${commit}`;
  if (!current || current.key !== key) {
    if (current?.state === "preparing") {
      return answer(res, 200, { ready: false, step: `Still preparing ${current.label}. This one starts after it.` });
    }
    current = { key, label: `${repository} at ${commit.slice(0, 7)}`, state: "preparing", step: "Starting.", error: null };
    void prepare(repository, commit);
  }
  if (current.state === "ready" && !(await health())) {
    current.state = "failed";
    current.error = "nyx serve stopped.";
  }
  if (current.state === "failed") {
    // Forget it, so "Try again" on the page starts over.
    const error = current.error;
    current = null;
    return answer(res, 200, { ready: false, failed: true, error });
  }
  return answer(res, 200, { ready: current.state === "ready", step: current.step });
});

server.listen(LISTEN, "127.0.0.1", () => {
  console.log(`dev scanner on http://127.0.0.1:${LISTEN}, running ${NYX} serve on port ${SERVE_PORT}`);
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, async () => {
    server.close();
    await stopServe();
    process.exit(0);
  });
}
