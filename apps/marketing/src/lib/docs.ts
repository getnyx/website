import { getCollection, type CollectionEntry } from "astro:content";

export type Doc = CollectionEntry<"docs">;
export type Product = "nyx" | "nyctos";

export const PRODUCT_TITLE: Record<Product, string> = { nyx: "Nyx", nyctos: "Nyctos" };

/** Page slug inside a product, e.g. "detectors/taint" for docs id "nyx/detectors/taint". */
export const slugOf = (d: Doc) => d.id.split("/").slice(1).join("/");
export const hrefOf = (d: Doc) => `/docs/${d.id}`;

// The product repositories use different title styles. Keep their Markdown
// intact and share the site labels across navigation, articles and search.
const labels = new Map([
  ["Get started", "Getting started"],
  ["Using nyx", "Using Nyx"],
  ["Quickstart", "Quick start"],
  ["Install", "Installation"],
  ["CLI Reference", "CLI reference"],
  ["nyx serve: the browser UI", "Browser UI guide"],
  ["Output Formats", "Output formats"],
  ["Language Maturity Matrix", "Language support"],
  ["Advanced Analysis", "Advanced analysis"],
  ["Product Store", "Product store"],
  ["Attack Graph", "Attack graph"],
  ["Business Logic Templates", "Business logic templates"],
]);

export async function docsFor(product: Product): Promise<Doc[]> {
  const all = await getCollection("docs", (d) => d.data.product === product);
  return all.map((doc) => ({
    ...doc,
    data: {
      ...doc.data,
      title: labels.get(doc.data.title) ?? doc.data.title,
      section: labels.get(doc.data.section) ?? doc.data.section,
    },
  })).sort((a, b) => a.data.order - b.data.order || a.id.localeCompare(b.id));
}

type DocGroup = { section: string; overview?: Doc; pages: Doc[] };

/** When a page and its section share a title, link the heading once. */
export function groups(docs: Doc[]): DocGroup[] {
  const out = new Map<string, DocGroup>();
  for (const doc of docs) {
    const { section, title } = doc.data;
    let group = out.get(section);
    if (!group) {
      group = { section, pages: [] };
      out.set(section, group);
    }
    if (section === title && !group.overview) group.overview = doc;
    else group.pages.push(doc);
  }
  return [...out.values()];
}
