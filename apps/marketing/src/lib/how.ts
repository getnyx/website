/**
 * Helpers for /how-it-works. Every number, tree, graph and bit on that page
 * comes from src/data/how-it-works.json, which holds the output of a real Nyx
 * run (build from getnyx/nyx master, reporting 0.9.0) on two versions of one
 * Flask file: `vuln` (html.escape in build_cmd) and `fixed` (shlex.quote).
 * The JSON is produced by a capture script, not written by hand.
 */
import raw from "../data/how-it-works.json";

export type AstNode = { k: string; f: string | null; b: [number, number]; s: [number, number]; t: string | null; c: AstNode[] };
export type VariantKey = "vuln" | "fixed";
export const VARIANTS: VariantKey[] = ["vuln", "fixed"];

// The JSON is large and loosely typed; the page reads only what it needs.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const data = raw as any;
export const CAPS: string[] = data.caps;

/** Short labels for the 24 capability bits, in bit order. */
export const CAP_SHORT = [
  "ENV", "HTML", "SHELL", "URL", "JSON", "FILE", "FMT", "SQL", "DESER", "SSRF", "CODE", "CRYPTO",
  "AUTHZ", "EXFIL", "LDAP", "XPATH", "HEADER", "REDIR", "SSTI", "XXE", "PROTO", "TRUST", "LOG", "NOSQL",
];

export const capBit = (name: string) => CAPS.indexOf(name);
export const ALL_CAPS = (1 << 24) - 1;
export const hex = (n: number) => "0x" + n.toString(16).toUpperCase().padStart(6, "0");

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export { esc };

/** All leaf nodes of the tree, in source order. */
export function leaves(n: AstNode, out: AstNode[] = []): AstNode[] {
  if (n.c.length === 0) out.push(n);
  else n.c.forEach((c) => leaves(c, out));
  return out;
}

export function countNodes(n: AstNode): number {
  return 1 + n.c.reduce((a, c) => a + countNodes(c), 0);
}

const KEYWORDS = new Set(["import", "from", "def", "return", "if", "not", "else", "for", "in", "while", "and", "or", "True", "False", "None"]);

export type Mark = { b: [number, number]; cls: string; title?: string };

/**
 * Render source as lines of tokens. Each tree-sitter leaf becomes a span
 * carrying its byte range (data-b), so the page script can light up any
 * byte range Nyx reports (CFG node spans, SSA spans, AST nodes).
 * `marks` add classes to every leaf inside a range; `focus` lists 1-based
 * lines that stay visible on narrow screens.
 */
export function renderCode(code: string, ast: AstNode, marks: Mark[] = [], focus?: number[]): string {
  const ls = leaves(ast).filter((l) => l.b[1] > l.b[0]);
  const lineStarts: number[] = [0];
  for (let i = 0; i < code.length; i++) if (code[i] === "\n") lineStarts.push(i + 1);
  const rows: string[] = [];
  let li = 0;
  for (let ln = 0; ln < lineStarts.length; ln++) {
    const start = lineStarts[ln]!;
    const end = ln + 1 < lineStarts.length ? lineStarts[ln + 1]! - 1 : code.length;
    if (start >= code.length && ln === lineStarts.length - 1) break;
    let pos = start;
    let html = "";
    const gap = (a: number, b: number) => {
      if (b <= a) return;
      const text = code.slice(a, b);
      html += text.split(/(\b[A-Za-z_]+\b)/).map((w) => (KEYWORDS.has(w) ? `<span class="kw">${w}</span>` : esc(w))).join("");
    };
    while (li < ls.length && ls[li]!.b[0] < end) {
      const l = ls[li]!;
      if (l.b[0] < start) { li++; continue; }
      gap(pos, l.b[0]);
      const cls = ["tk", "k-" + l.k];
      const titles: string[] = [];
      for (const m of marks) {
        if (l.b[0] >= m.b[0] && l.b[1] <= m.b[1]) {
          cls.push(m.cls);
          if (m.title) titles.push(m.title);
        }
      }
      const text = code.slice(l.b[0], Math.min(l.b[1], end));
      html += `<span class="${cls.join(" ")}" data-b="${l.b[0]}-${l.b[1]}"${titles.length ? ` title="${esc(titles.join(" · "))}"` : ""}>${esc(text)}</span>`;
      pos = Math.min(l.b[1], end);
      li++;
    }
    gap(pos, end);
    const hidden = focus && !focus.includes(ln + 1);
    rows.push(`<span class="ln${hidden ? " ln-out" : ""}" data-ln="${ln + 1}"><span class="no">${ln + 1}</span><span class="tx">${html || " "}</span></span>`);
  }
  return rows.join("");
}

/** Byte range of the first leaf whose text matches, searching from `from`. */
export function findBytes(code: string, needle: string, from = 0): [number, number] {
  const i = code.indexOf(needle, from);
  if (i < 0) throw new Error(`not in code: ${needle}`);
  return [i, i + needle.length];
}

/** Line number (1-based) of a byte offset. */
export function lineOf(code: string, byte: number): number {
  let n = 1;
  for (let i = 0; i < byte && i < code.length; i++) if (code[i] === "\n") n++;
  return n;
}

export function v(key: VariantKey) {
  return data.variants[key];
}

/** Find the deepest AST node that exactly covers [a, b). */
export function nodeAt(n: AstNode, a: number, b: number): AstNode | null {
  if (n.b[0] > a || n.b[1] < b) return null;
  for (const c of n.c) {
    const hit = nodeAt(c, a, b);
    if (hit) return hit;
  }
  return n;
}
