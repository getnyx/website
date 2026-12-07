const enc = new TextEncoder();

export function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(data: string | ArrayBuffer | Uint8Array): Promise<string> {
  const bytes = typeof data === "string" ? enc.encode(data) : data;
  return toHex(await crypto.subtle.digest("SHA-256", bytes));
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

export async function hmacHex(secret: string, data: Uint8Array): Promise<string> {
  return toHex(await crypto.subtle.sign("HMAC", await hmacKey(secret), data));
}

/** Constant-time comparison of two strings (compares HMACs, so lengths leak nothing useful). */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const key = await crypto.subtle.importKey("raw", crypto.getRandomValues(new Uint8Array(32)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const [x, y] = await Promise.all([crypto.subtle.sign("HMAC", key, enc.encode(a)), crypto.subtle.sign("HMAC", key, enc.encode(b))]);
  const u = new Uint8Array(x);
  const v = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= u[i]! ^ v[i]!;
  return diff === 0;
}

/**
 * Verify "sha256=<hex>" over "<timestamp>.<body>". Rejects timestamps more than
 * `skewSeconds` from now in either direction.
 */
export async function verifySignature(opts: {
  secret: string;
  timestamp: string | null;
  signature: string | null;
  body: Uint8Array;
  nowSeconds: number;
  skewSeconds?: number;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const { secret, timestamp, signature, body, nowSeconds, skewSeconds = 300 } = opts;
  if (!timestamp || !/^\d{9,11}$/.test(timestamp)) return { ok: false, reason: "missing or malformed timestamp" };
  if (Math.abs(nowSeconds - Number(timestamp)) > skewSeconds) return { ok: false, reason: "stale timestamp" };
  if (!signature || !/^sha256=[0-9a-f]{64}$/.test(signature)) return { ok: false, reason: "missing or malformed signature" };
  const signed = new Uint8Array(timestamp.length + 1 + body.length);
  signed.set(enc.encode(timestamp + "."), 0);
  signed.set(body, timestamp.length + 1);
  const expected = "sha256=" + (await hmacHex(secret, signed));
  return (await safeEqual(expected, signature)) ? { ok: true } : { ok: false, reason: "bad signature" };
}

/** Keyed hash of a client address, so rate limits never store the address itself. */
export async function clientKey(ip: string, key: string | undefined): Promise<string> {
  return (await hmacHex(key || "development-only-key", enc.encode(ip))).slice(0, 32);
}
