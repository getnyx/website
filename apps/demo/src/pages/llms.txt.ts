/** llms.txt for demo.getnyx.io. */
import { siteUrl } from "@getnyx/config";

export function GET() {
  const base = siteUrl("demo", import.meta.env);
  const marketing = siteUrl("marketing", import.meta.env);
  const text = [
    "# Nyx live demo",
    "",
    `> Scan any public GitHub repository with Nyx, the open-source static security scanner (${marketing}), and browse the results in Nyx's own browser UI (\`nyx serve\`). Free, no account.`,
    "",
    `- [Start a scan](${base}/)`,
    `- [About Nyx](${marketing}/)`,
    `- [Nyx documentation](${marketing}/docs/nyx)`,
    `- [Benchmarks](${siteUrl("benchmark", import.meta.env)})`,
    "",
  ].join("\n");
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
