/**
 * Fixed-window counters in D1. Approximate under heavy concurrency (two requests
 * can read the same count), which is acceptable for abuse limits; the daily cap
 * is also enforced again inside the job insert.
 */
export async function hit(db: D1Database, key: string, windowSeconds: number, limit: number, nowMs = Date.now()): Promise<{ allowed: boolean; retryAfter: number }> {
  const windowStart = Math.floor(nowMs / 1000 / windowSeconds) * windowSeconds;
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1)
       ON CONFLICT (key, window_start) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .bind(key, windowStart)
    .first<{ count: number }>();
  const count = row?.count ?? 1;
  const retryAfter = windowStart + windowSeconds - Math.floor(nowMs / 1000);
  return { allowed: count <= limit, retryAfter: Math.max(1, retryAfter) };
}

export async function cleanup(db: D1Database, nowMs = Date.now()): Promise<void> {
  // Windows are at most a day long; keep one day of history at most.
  await db.prepare("DELETE FROM rate_limits WHERE window_start < ?1").bind(Math.floor(nowMs / 1000) - 86_400).run();
}
