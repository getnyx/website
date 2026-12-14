import { SITES } from "@getnyx/config";

type Entity = Record<string, unknown>;
interface PageInfo {
  canonical: string;
  title: string;
  description: string;
  siteName: string;
  image: string;
  width: number;
  height: number;
  entities: Entity[];
}

const context = "https://schema.org";
const publisher = { "@type": "Organization", "@id": SITES.marketing + "/#org", name: "GetNyx", url: SITES.marketing + "/" };

// Only navigable parents belong here. Some URL segments (e.g. /datasets)
// group routes without having a page of their own.
const sections = new Map([
  ["/blog", "Blog"], ["/docs", "Documentation"], ["/docs/nyx", "Nyx"],
  ["/docs/nyctos", "Nyctos"], ["/docs/nyx/detectors", "Detectors"],
  ["/docs/nyctos/triggers", "Triggers"], ["/runs", "All runs"],
]);

function breadcrumbs(url: URL, siteName: string, title: string) {
  const trail = [{ name: siteName, item: url.origin + "/" }];
  for (const [path, name] of sections) {
    if (url.pathname.startsWith(path + "/")) trail.push({ name, item: url.origin + path });
  }
  trail.push({ name: sections.get(url.pathname) ?? title.split(" | ")[0]!, item: url.href });
  return {
    "@type": "BreadcrumbList",
    itemListElement: trail.map((entry, i) => ({ "@type": "ListItem", position: i + 1, ...entry })),
  };
}

/** Link each page to its site and the entity it describes using stable, absolute IDs. */
export function pageMetadata({ canonical, title, description, siteName, image, width, height, entities }: PageInfo): Entity[] {
  const url = new URL(canonical);
  const home = url.pathname === "/";
  const website = {
    "@type": "WebSite", "@id": url.origin + "/#website", url: url.origin + "/",
    name: siteName, inLanguage: "en", publisher,
  };
  const pageId = canonical + "#webpage";
  const [subject, ...related] = entities;
  const main = subject && {
    "@context": context, "@id": canonical + "#main", url: canonical, description, image,
    mainEntityOfPage: { "@id": pageId }, publisher, ...subject,
  };
  const page = {
    "@context": context,
    "@type": "WebPage",
    "@id": pageId,
    url: canonical, name: title, description, inLanguage: "en",
    isPartOf: home ? { "@id": website["@id"] } : website,
    primaryImageOfPage: { "@type": "ImageObject", url: image, width, height },
    mainEntity: main && { "@id": main["@id"] },
    breadcrumb: home ? undefined : breadcrumbs(url, siteName, title),
  };
  return [page, ...(home ? [{ "@context": context, ...website }] : []), ...(main ? [main] : []), ...related];
}
