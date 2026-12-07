/** Enterprise early-access requests from getnyx.io/enterprise. */
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { limits } from "../env";
import { ApiError, clientIp, nowIso, readBody } from "../http";
import { clientKey } from "../crypto";
import { hit } from "../ratelimit";
import { verifyTurnstile } from "../turnstile";

export const contact = new Hono<AppEnv>();

const text = (max: number) => z.string().trim().min(1).max(max).refine((s) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s));
const request = z.object({
  name: text(120),
  email: z.string().trim().max(200).email(),
  company: text(200),
  repos: z.enum(["1-10", "11-100", "101-1000", "1000+"]),
  message: text(4000),
  website: z.string().max(0).optional().default(""), // honeypot: must stay empty
  "cf-turnstile-response": z.string().max(4096).optional(),
});

contact.post("/contact", async (c) => {
  const raw = await readBody(c.req.raw, 16 * 1024);
  const ctype = c.req.header("content-type") ?? "";
  const wantsJson = (c.req.header("accept") ?? "").includes("application/json");
  let data: Record<string, unknown>;
  try {
    const s = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(raw);
    data = ctype.includes("application/json") ? JSON.parse(s) : Object.fromEntries(new URLSearchParams(s));
  } catch {
    throw new ApiError(400, "bad_body", "Could not read the form.");
  }
  const p = request.safeParse(data);
  if (!p.success) throw new ApiError(400, "invalid_form", "Please fill in every field with a valid email address.");
  const ip = clientIp(c);
  if (!(await verifyTurnstile(c.env, p.data["cf-turnstile-response"], ip, c.get("fetch")))) {
    throw new ApiError(403, "turnstile_failed", "The spam check did not pass. Please try again.");
  }
  const rl = await hit(c.env.DB, `contact:${await clientKey(ip, c.env.IP_HASH_KEY)}`, 3600, limits(c.env).contactsPerIpPerHour);
  if (!rl.allowed) throw new ApiError(429, "rate_limited", "Too many messages from your network. Please email us instead.", { "retry-after": String(rl.retryAfter) });
  await c.env.DB.prepare("INSERT INTO contact_requests (id, name, email, company, repos, message, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)")
    .bind(crypto.randomUUID(), p.data.name, p.data.email, p.data.company, p.data.repos, p.data.message, nowIso())
    .run();
  if (wantsJson) return c.json({ ok: true }, 200);
  const back = (c.env.MARKETING_URL ?? "https://getnyx.io").replace(/\/$/, "");
  return c.redirect(`${back}/enterprise?sent=1`, 303);
});
