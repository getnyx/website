export function GET() {
  return new Response("User-agent: *\nAllow: /$\nDisallow: /s/\nDisallow: /_demo/\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
}
