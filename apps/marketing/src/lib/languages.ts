/**
 * Language pages are generated from Nyx's own language-maturity document (synced
 * from getnyx/nyx), so the website can never claim more than the project does.
 */
import fs from "node:fs";
import path from "node:path";

export type Language = {
  slug: string;
  name: string;
  tier: "Stable" | "Preview";
  sinkClasses: number | null;
  scoredCases: number | null;
  frameworks: string;
  detail: string;
};

const SLUGS: Record<string, string> = {
  Python: "python",
  JavaScript: "javascript",
  TypeScript: "typescript",
  Go: "go",
  Java: "java",
  PHP: "php",
  Ruby: "ruby",
  Rust: "rust",
  C: "c",
  "C++": "cpp",
};

export const BENCHMARK_LANGUAGE: Record<string, string> = {
  python: "python",
  javascript: "javascript",
  typescript: "typescript",
  go: "go",
  java: "java",
  php: "php",
  ruby: "ruby",
  rust: "rust",
  c: "c",
  cpp: "cpp",
};

function source(): string {
  return fs.readFileSync(path.join(process.cwd(), "src/content/docs/nyx/language-maturity.md"), "utf8");
}

export function languages(): Language[] {
  const md = source();
  const tierOf = (name: string): "Stable" | "Preview" => {
    const row = md.split("\n").find((l) => l.startsWith("| Stable"));
    return row && row.includes(name) ? "Stable" : "Preview";
  };
  const rows = new Map<string, { sink: number; cases: number; fw: string }>();
  for (const line of md.split("\n")) {
    const m = line.match(/^\|\s*([A-Za-z+]+)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(.+?)\s*\|$/);
    if (m && SLUGS[m[1]!]) rows.set(m[1]!, { sink: Number(m[2]), cases: Number(m[3]), fw: m[4]! });
  }
  const details = new Map<string, string>();
  const parts = md.split(/^#### /m).slice(1);
  for (const p of parts) {
    const [head, ...rest] = p.split("\n");
    const name = head!.trim();
    const body = rest.join("\n").split(/^#{2,3} /m)[0]!.trim();
    details.set(name, body);
  }
  return Object.entries(SLUGS).map(([name, slug]) => {
    const r = rows.get(name);
    return {
      slug,
      name,
      tier: tierOf(name === "C" ? "C," : name),
      sinkClasses: r?.sink ?? null,
      scoredCases: r?.cases ?? null,
      frameworks: r?.fw ?? "",
      detail: details.get(name) ?? "",
    };
  });
}
