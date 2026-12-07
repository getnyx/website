import { TURNSTILE_TEST_SECRET, type Env } from "./env";

const VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Server-side Turnstile check. Fails closed: no secret or no token means no. */
export async function verifyTurnstile(env: Env, token: string | undefined, ip: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  const secret = env.TURNSTILE_SECRET ?? (env.ENVIRONMENT === "development" ? TURNSTILE_TEST_SECRET : undefined);
  if (!secret || !token || token.length > 4096) return false;
  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  form.append("remoteip", ip);
  form.append("idempotency_key", crypto.randomUUID());
  try {
    const res = await fetcher(VERIFY, { method: "POST", body: form });
    if (!res.ok) return false;
    const body = (await res.json()) as { success?: boolean };
    return body.success === true;
  } catch {
    return false;
  }
}
