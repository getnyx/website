import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { mapPath, redirectUrl } from "../src/map";
import worker from "../src/index";

const here = path.dirname(new URL(import.meta.url).pathname);
const lines = (f: string) => fs.readFileSync(path.join(here, "fixtures", f), "utf8").split("\n").filter(Boolean);
const dist = path.resolve(here, "../../marketing/dist");

/** A path exists on the built marketing site (build format "file": /a/b → a/b.html). */
function existsOnNewSite(p: string): boolean {
  if (p === "/") return fs.existsSync(path.join(dist, "index.html"));
  const rel = p.slice(1);
  return [rel, `${rel}.html`].some((c) => fs.existsSync(path.join(dist, c)) && fs.statSync(path.join(dist, c)).isFile());
}

describe("redirect map", () => {
  it("maps known pages", () => {
    expect(mapPath("/scanner.html")).toBe("/");
    expect(mapPath("/llms-full.txt")).toBe("/llms-full.txt");
    expect(mapPath("/agent")).toBe("/nyctos");
    expect(mapPath("/news/")).toBe("/blog");
    expect(mapPath("/news/nyx-0-9-0")).toBe("/blog/nyx-0-9-0");
    expect(mapPath("/news/feed.xml")).toBe("/rss.xml");
    expect(mapPath("/docs/quickstart.html")).toBe("/docs/nyx/quickstart");
    expect(mapPath("/docs/agent/triggers/")).toBe("/docs/nyctos/triggers");
    expect(mapPath("/docs/agent/index.html")).toBe("/docs/nyctos");
    expect(mapPath("/docs/assets/x.png")).toBe("/docs/nyx/assets/x.png");
  });

  it("keeps the query string and never chains", () => {
    expect(redirectUrl("https://nyxsec.dev/docs/cli?x=1")).toBe("https://getnyx.io/docs/nyx/cli?x=1");
    for (const u of lines("nyxsec-sitemap.txt")) {
      const once = mapPath(new URL(u).pathname);
      expect(mapPath(once)).toBe(once);
    }
  });

  it.skipIf(!fs.existsSync(dist))("sends every old URL to a page that exists on the new site", () => {
    const missing = [...lines("nyxsec-sitemap.txt"), ...lines("nyxsec-files.txt")]
      .map((u) => mapPath(new URL(u).pathname))
      .filter((p) => !existsOnNewSite(p));
    expect(missing).toEqual([]);
  });

  it("redirects the legacy sitemap to the live sitemap index", () => {
    for (const host of ["nyxsec.dev", "www.nyxsec.dev"]) {
      const res = worker.fetch(new Request(`https://${host}/sitemap.xml`));
      expect(res.status).toBe(301);
      expect(res.headers.get("location")).toBe("https://getnyx.io/sitemap-index.xml");
    }
  });

  it("answers with a 301", async () => {
    const res = worker.fetch(new Request("https://www.nyxsec.dev/scanner"));
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("https://getnyx.io/");
    expect(worker.fetch(new Request("https://nyxsec.dev/", { method: "POST" })).status).toBe(405);
  });
});
