-- Demo scans are shown from a snapshot of Nyx's answers (getnyx/benchmarks
-- scripts/demo_serve_scan.py), kept here instead of in R2 so the site needs no
-- paid Cloudflare products. The header lists every answer and where its gzip
-- body sits in the bodies, which are stored in parts below D1's 2 MB row limit.
CREATE TABLE demo_snapshots (
  job_id TEXT PRIMARY KEY,
  nyx_version TEXT,
  header TEXT NOT NULL,
  bodies_size INTEGER NOT NULL,
  part_size INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE demo_snapshot_parts (
  job_id TEXT NOT NULL,
  part INTEGER NOT NULL,
  bytes BLOB NOT NULL,
  PRIMARY KEY (job_id, part)
);
