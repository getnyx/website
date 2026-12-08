/**
 * llms-full.txt: every documentation page as plain Markdown in one file, for
 * assistants that read a whole site at once (https://llmstxt.org).
 */
import type { APIContext } from "astro";
import { getCollection } from "astro:content";

export async function GET({ site }: APIContext) {
  const base = site!.toString().replace(/\/$/, "");
  const docs = (await getCollection("docs")).sort((a, b) => b.data.product.localeCompare(a.data.product) || a.data.order - b.data.order);
  const parts = [
    "# GetNyx documentation",
    "",
    `> Full text of the Nyx and Nyctos documentation at ${base}/docs. Summary and benchmark standing: ${base}/llms.txt.`,
    "",
    ...docs.map((d) => [`# ${d.data.product === "nyx" ? "Nyx" : "Nyctos"}: ${d.data.title}`, "", `Source: ${base}/docs/${d.id}`, "", (d.body ?? "").trim(), ""].join("\n")),
  ];
  return new Response(parts.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
