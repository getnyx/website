import { getCollection, type CollectionEntry } from "astro:content";

export type Doc = CollectionEntry<"docs">;
export type Product = "nyx" | "nyctos";

export const PRODUCT_TITLE: Record<Product, string> = { nyx: "Nyx", nyctos: "Nyctos" };

/** Page slug inside a product, e.g. "detectors/taint" for docs id "nyx/detectors/taint". */
export const slugOf = (d: Doc) => d.id.split("/").slice(1).join("/");
export const hrefOf = (d: Doc) => `/docs/${d.id}`;

export async function docsFor(product: Product): Promise<Doc[]> {
  const all = await getCollection("docs", (d) => d.data.product === product);
  return all.sort((a, b) => a.data.order - b.data.order || a.id.localeCompare(b.id));
}

/** Sidebar groups in first-appearance order of their pages. */
export function groups(docs: Doc[]): { section: string; pages: Doc[] }[] {
  const out: { section: string; pages: Doc[] }[] = [];
  for (const d of docs) {
    const g = out.find((x) => x.section === d.data.section) ?? (out.push({ section: d.data.section, pages: [] }), out[out.length - 1]!);
    g.pages.push(d);
  }
  return out;
}
