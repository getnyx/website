import type { APIRoute } from "astro";
import { CONTACT, siteUrl } from "@getnyx/config";

// RFC 9116. Expires is a year after the build, so a stale deploy is visible.
export const GET: APIRoute = () => {
  const expires = new Date(Date.now() + 365 * 86_400_000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const site = siteUrl("marketing", import.meta.env);
  const body = [
    `Contact: ${CONTACT.nyxAdvisories}`,
    `Contact: ${CONTACT.websiteAdvisories}`,
    `Contact: mailto:${CONTACT.email}`,
    `Expires: ${expires}`,
    `Policy: ${site}/security`,
    `Canonical: ${site}/.well-known/security.txt`,
    "Preferred-Languages: en",
    "",
  ].join("\n");
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });
};
