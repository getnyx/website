import fs from "node:fs";
import path from "node:path";

export type Release = { version: string; date: string; sections: { title: string; items: number }[] };

/** Releases parsed from Nyx's Keep-a-Changelog file (synced docs). "Unreleased" is skipped. */
export function nyxReleases(): Release[] {
  const md = fs.readFileSync(path.join(process.cwd(), "src/content/docs/nyx/changelog.md"), "utf8");
  const out: Release[] = [];
  let cur: Release | null = null;
  let sec: { title: string; items: number } | null = null;
  for (const line of md.split("\n")) {
    const r = line.match(/^## \[([^\]]+)\] - (\d{4}-\d{2}-\d{2})/);
    if (r) {
      cur = { version: r[1]!, date: r[2]!, sections: [] };
      out.push(cur);
      sec = null;
      continue;
    }
    if (line.startsWith("## ")) { cur = null; continue; }
    const s = line.match(/^### (.+)/);
    if (s && cur) { sec = { title: s[1]!.trim(), items: 0 }; cur.sections.push(sec); continue; }
    if (/^- /.test(line) && sec) sec.items++;
  }
  return out;
}

/** GitHub-style heading anchor, matching Astro's slugger for simple headings. */
export const anchor = (version: string, date: string) => `${version}---${date}`.toLowerCase().replace(/[^a-z0-9-]/g, "");
