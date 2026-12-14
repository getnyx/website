/** llms.txt for demo.getnyx.io. */
import { demoDescription } from "../metadata";
import { siteUrl } from "@getnyx/config";

export function GET() {
  const base = siteUrl("demo", import.meta.env);
  const marketing = siteUrl("marketing", import.meta.env);
  const text = [
    "# Nyx demo",
    "",
    `> ${demoDescription}`,
    "",
    `- [Open the sample report](${base}/ledger-service)`,
    `- Check [public scan availability](${base}/). Repository names and results are public.`,
    `- [Browser UI guide](${marketing}/docs/nyx/serve)`,
    `- [Download Nyx for local use](${marketing}/download)`,
    `- [About Nyx](${marketing}/)`,
    `- [Nyx documentation](${marketing}/docs/nyx)`,
    `- [Benchmarks](${siteUrl("benchmark", import.meta.env)}/)`,
    "",
  ].join("\n");
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
