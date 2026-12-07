-- Demo scan jobs. One row per job; ids are random UUIDv4 and unguessable.
CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  target TEXT NOT NULL,
  repository TEXT NOT NULL,
  commit_sha TEXT NOT NULL,
  preset TEXT NOT NULL CHECK (preset IN ('default', 'full')),
  scanner_version TEXT NOT NULL,
  config_digest TEXT NOT NULL,
  -- target, commit, preset, scanner and config: identical keys give identical results.
  cache_key TEXT NOT NULL,
  provider TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'dispatched', 'running', 'succeeded', 'failed', 'cancelled', 'timed_out')),
  source TEXT NOT NULL CHECK (source IN ('live', 'cached')),
  provider_run_id TEXT,
  provider_run_url TEXT,
  error TEXT,
  result_key TEXT,
  requester TEXT NOT NULL CHECK (requester IN ('public', 'admin', 'fixture')),
  created_at TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX jobs_cache ON jobs (cache_key, status, completed_at);
CREATE INDEX jobs_open ON jobs (status, created_at);
CREATE INDEX jobs_created ON jobs (created_at);

-- Every status change, in order. The events stream replays these; nothing else is sent.
CREATE TABLE job_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id TEXT NOT NULL REFERENCES jobs (id),
  status TEXT NOT NULL,
  detail TEXT,
  at TEXT NOT NULL
);
CREATE INDEX job_events_job ON job_events (job_id, seq);

-- Idempotency-Key header values map to the job they created, for 24 hours.
CREATE TABLE idempotency (
  key_hash TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Signed deliveries already accepted (callback and ingest), for replay protection.
CREATE TABLE deliveries (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  received_at TEXT NOT NULL
);

-- Fixed-window counters. Keys hold a keyed hash of the client address, never the address.
CREATE TABLE rate_limits (
  key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (key, window_start)
);

-- Enterprise early-access requests. Deleted after 12 months by the scheduled cleanup.
CREATE TABLE contact_requests (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  company TEXT NOT NULL,
  repos TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Benchmark publication notices from getnyx/benchmarks.
CREATE TABLE benchmark_publications (
  index_sha256 TEXT PRIMARY KEY,
  run_ids TEXT NOT NULL,
  received_at TEXT NOT NULL
);
