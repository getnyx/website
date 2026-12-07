/**
 * Demo scan snapshots: what Nyx's UI showed for one scan, made in GitHub
 * Actions by getnyx/benchmarks scripts/demo_serve_scan.py and uploaded there as
 * an artifact (a zip holding snapshot.bin and summary.json).
 *
 * snapshot.bin is b"NYXSNAP1", a 4-byte big-endian header length, the header as
 * JSON, then gzip bodies at the offsets the header gives. The API keeps the
 * header as text and the bodies in parts under D1's 2 MB row limit, and reads
 * one body back with substr(), so no request handles more than it needs. That
 * keeps every request inside the Workers free plan's CPU limit.
 */
import { demoSummary, type DemoSummary } from "@getnyx/schemas";
import { nowIso } from "./http";

export const MAGIC = "NYXSNAP1";
export const PART_SIZE = 1_800_000;
/** Bounds well inside D1's free plan (500 MB a database, 2 MB a row). */
export const MAX_SNAPSHOT_BYTES = 25_000_000;
const MAX_HEADER_BYTES = 1_800_000;

export type Entry = [status: number, contentType: string, offset: number, length: number];
export type SnapshotHeader = {
  schema: 1;
  nyx_version: string | null;
  scan_root: string;
  summary: DemoSummary;
  entries: Record<string, Entry>;
  omitted?: Record<string, number>;
};

export class SnapshotError extends Error {}

const u16 = (b: Uint8Array, o: number) => b[o]! | (b[o + 1]! << 8);
const u32 = (b: Uint8Array, o: number) => (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16) | (b[o + 3]! << 24)) >>> 0;

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** One file out of a zip (stored or deflated), or null if the zip has no such file. */
export async function unzipFile(zip: Uint8Array, name: string): Promise<Uint8Array | null> {
  // End of central directory: 22 bytes plus a comment of up to 64 KiB.
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 65_535); i--) {
    if (u32(zip, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new SnapshotError("not a zip file");
  const count = u16(zip, eocd + 10);
  let p = u32(zip, eocd + 16);
  const want = new TextEncoder().encode(name);
  for (let n = 0; n < count; n++) {
    if (p + 46 > zip.length || u32(zip, p) !== 0x02014b50) throw new SnapshotError("bad zip directory");
    const method = u16(zip, p + 10);
    let size = u32(zip, p + 20);
    const nameLen = u16(zip, p + 28);
    const extraLen = u16(zip, p + 30);
    const commentLen = u16(zip, p + 32);
    let local = u32(zip, p + 42);
    const fname = zip.subarray(p + 46, p + 46 + nameLen);
    if (fname.length === want.length && fname.every((c, i) => c === want[i])) {
      // Zip64: the real sizes and offset are in the 0x0001 extra field.
      if (size === 0xffffffff || local === 0xffffffff) {
        const ex = zip.subarray(p + 46 + nameLen, p + 46 + nameLen + extraLen);
        for (let e = 0; e + 4 <= ex.length; ) {
          const id = u16(ex, e);
          const len = u16(ex, e + 2);
          if (id === 0x0001) {
            let q = e + 4;
            if (u32(zip, p + 24) === 0xffffffff) q += 8; // uncompressed size comes first
            if (size === 0xffffffff) {
              size = u32(ex, q) + u32(ex, q + 4) * 2 ** 32;
              q += 8;
            }
            if (local === 0xffffffff) local = u32(ex, q) + u32(ex, q + 4) * 2 ** 32;
          }
          e += 4 + len;
        }
      }
      if (u32(zip, local) !== 0x04034b50) throw new SnapshotError("bad zip entry");
      const start = local + 30 + u16(zip, local + 26) + u16(zip, local + 28);
      const data = zip.subarray(start, start + size);
      if (data.length !== size) throw new SnapshotError("truncated zip entry");
      if (method === 0) return data;
      if (method === 8) return inflateRaw(data);
      throw new SnapshotError(`unsupported zip method ${method}`);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

/** Split snapshot.bin into its checked header and its bodies. */
export function parseSnapshot(bin: Uint8Array): { header: SnapshotHeader; headerText: string; bodies: Uint8Array } {
  if (bin.length < 12 || new TextDecoder().decode(bin.subarray(0, 8)) !== MAGIC) throw new SnapshotError("not a Nyx demo snapshot");
  if (bin.length > MAX_SNAPSHOT_BYTES) throw new SnapshotError("snapshot is too large");
  const n = ((bin[8]! << 24) | (bin[9]! << 16) | (bin[10]! << 8) | bin[11]!) >>> 0;
  if (n > MAX_HEADER_BYTES || 12 + n > bin.length) throw new SnapshotError("bad snapshot header length");
  const headerText = new TextDecoder().decode(bin.subarray(12, 12 + n));
  let header: SnapshotHeader;
  try {
    header = JSON.parse(headerText) as SnapshotHeader;
  } catch {
    throw new SnapshotError("snapshot header is not JSON");
  }
  if (header.schema !== 1 || typeof header.entries !== "object" || header.entries === null) throw new SnapshotError("unknown snapshot schema");
  const summary = demoSummary.safeParse(header.summary);
  if (!summary.success) throw new SnapshotError("snapshot summary does not match the schema");
  header.summary = summary.data;
  const bodies = bin.subarray(12 + n);
  for (const [key, e] of Object.entries(header.entries)) {
    const ok =
      key.length <= 2000 &&
      Array.isArray(e) &&
      Number.isInteger(e[0]) &&
      typeof e[1] === "string" &&
      e[1].length <= 200 &&
      Number.isInteger(e[2]) &&
      Number.isInteger(e[3]) &&
      e[2] >= 0 &&
      e[3] >= 0 &&
      e[2] + e[3] <= bodies.length;
    if (!ok) throw new SnapshotError("snapshot entry out of range");
  }
  return { header, headerText, bodies };
}

/** Store a parsed snapshot for a job, replacing any earlier one. */
export async function storeSnapshot(db: D1Database, jobId: string, header: SnapshotHeader, headerText: string, bodies: Uint8Array): Promise<void> {
  const stmts = [db.prepare("DELETE FROM demo_snapshot_parts WHERE job_id = ?1").bind(jobId)];
  for (let part = 0, off = 0; off < bodies.length; part++, off += PART_SIZE) {
    stmts.push(db.prepare("INSERT INTO demo_snapshot_parts (job_id, part, bytes) VALUES (?1, ?2, ?3)").bind(jobId, part, bodies.subarray(off, off + PART_SIZE)));
  }
  stmts.push(
    db
      .prepare(
        "INSERT OR REPLACE INTO demo_snapshots (job_id, nyx_version, header, bodies_size, part_size, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
      )
      .bind(jobId, header.nyx_version, headerText, bodies.length, PART_SIZE, nowIso()),
  );
  await db.batch(stmts);
}

export type SnapshotMeta = { header: SnapshotHeader; partSize: number };

// Headers never change once stored, so each isolate keeps the ones it has read.
const headers = new Map<string, SnapshotMeta>();

export async function snapshotMeta(db: D1Database, jobId: string): Promise<SnapshotMeta | null> {
  const hit = headers.get(jobId);
  if (hit) return hit;
  const row = await db.prepare("SELECT header, part_size FROM demo_snapshots WHERE job_id = ?1").bind(jobId).first<{ header: string; part_size: number }>();
  if (!row) return null;
  const meta = { header: JSON.parse(row.header) as SnapshotHeader, partSize: row.part_size };
  if (headers.size > 200) headers.clear();
  headers.set(jobId, meta);
  return meta;
}

/** One answer's gzip body, read straight out of the parts that hold it. */
export async function snapshotBody(db: D1Database, jobId: string, meta: SnapshotMeta, entry: Entry): Promise<Uint8Array> {
  const [, , offset, length] = entry;
  const out = new Uint8Array(length);
  let done = 0;
  while (done < length) {
    const at = offset + done;
    const part = Math.floor(at / meta.partSize);
    const within = at - part * meta.partSize;
    const take = Math.min(length - done, meta.partSize - within);
    const row = await db
      .prepare("SELECT substr(bytes, ?1, ?2) AS b FROM demo_snapshot_parts WHERE job_id = ?3 AND part = ?4")
      .bind(within + 1, take, jobId, part)
      .first<{ b: number[] | ArrayBuffer }>();
    if (!row) throw new SnapshotError("snapshot part is missing");
    const bytes = row.b instanceof ArrayBuffer ? new Uint8Array(row.b) : Uint8Array.from(row.b);
    if (bytes.length !== take) throw new SnapshotError("snapshot part is short");
    out.set(bytes, done);
    done += take;
  }
  return out;
}

/** The bundle_key of a job whose result is a snapshot stored under `jobId`. Cached copies of a job keep it. */
export const snapshotKey = (jobId: string) => `snapshot:${jobId}`;
export const snapshotJobId = (bundleKey: string | null) => (bundleKey?.startsWith("snapshot:") ? bundleKey.slice(9) : null);

/** Keep the database well under the free plan's 500 MB. */
export const MAX_TOTAL_SNAPSHOT_BYTES = 350_000_000;

/**
 * Forget snapshots of scans that finished before `beforeIso`, then the oldest
 * ones while all of them together are over MAX_TOTAL_SNAPSHOT_BYTES. Their jobs
 * (and cached copies of them) lose their bundle_key, so they drop off the
 * recent list and are scanned again if asked for.
 */
export async function pruneSnapshots(db: D1Database, beforeIso: string): Promise<number> {
  const stale = await db
    .prepare("SELECT s.job_id FROM demo_snapshots s JOIN jobs j ON j.id = s.job_id WHERE j.completed_at < ?1")
    .bind(beforeIso)
    .all<{ job_id: string }>();
  const drop = new Set(stale.results.map((r) => r.job_id));
  const sizes = await db.prepare("SELECT job_id, bodies_size FROM demo_snapshots ORDER BY created_at").all<{ job_id: string; bodies_size: number }>();
  let total = sizes.results.filter((r) => !drop.has(r.job_id)).reduce((a, r) => a + r.bodies_size, 0);
  for (const r of sizes.results) {
    if (total <= MAX_TOTAL_SNAPSHOT_BYTES) break;
    if (drop.has(r.job_id)) continue;
    drop.add(r.job_id);
    total -= r.bodies_size;
  }
  // A few per run keeps each cron invocation small; the next run takes the rest.
  const ids = [...drop].slice(0, 5);
  if (!ids.length) return 0;
  const stmts = ids.flatMap((id) => [
    db.prepare("DELETE FROM demo_snapshot_parts WHERE job_id = ?1").bind(id),
    db.prepare("DELETE FROM demo_snapshots WHERE job_id = ?1").bind(id),
    db.prepare("UPDATE jobs SET bundle_key = NULL WHERE bundle_key = ?1").bind(snapshotKey(id)),
  ]);
  await db.batch(stmts);
  for (const id of ids) headers.delete(id);
  return ids.length;
}
