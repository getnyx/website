/** Cloudflare Worker bound to nyxsec.dev and www.nyxsec.dev: permanent redirects to getnyx.io. */
import { redirectUrl } from "./map";

export default {
  fetch(request: Request): Response {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
    }
    return new Response(null, {
      status: 301,
      headers: {
        location: redirectUrl(request.url),
        "cache-control": "public, max-age=86400",
        "x-robots-tag": "noindex",
      },
    });
  },
};
