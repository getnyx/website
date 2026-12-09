/**
 * How Nyx works, as one living terminal.
 *
 * Every character on screen is a glyph with an identity. Characters that come
 * from app.py are keyed by their line and column, so when the view changes
 * from source to syntax tree to flow graph to SSA to taint bits, the same
 * letters physically travel to their new place. Everything else is typed in.
 *
 * The data is Nyx's own output for the file (see how-it-works.astro). The
 * request you type on the first screen runs through a small model of the
 * route and of /bin/sh in how-sim.ts, in your browser.
 */
import { request, pyRepr, sh, type Trace, type Variant } from "./how-sim";

// ── Data ─────────────────────────────────────────────────────────────────────
type Span = [number, number];
type AstNode = { k: string; f: string | null; b: Span; c: AstNode[] };
type CfgNode = { id: number; kind: string; span: Span; labels: string[]; cond: string | null };
type Ins = { v: number; op: string; ops: string[]; name: string | null };
type Block = { id: number; phis: Ins[]; body: Ins[]; term: string };
type Fn = "thumb" | "build_cmd";
type Finding = { rule: string; sev: string; conf: string; score: number; parts: { k: string; n: number; note: string }[] };
type V = {
  code: string;
  san: string;
  ast: AstNode;
  cfg: Record<Fn, { nodes: CfgNode[]; edges: { s: number; t: number; k: string }[] }>;
  ssa: Record<Fn, Block[]>;
  taint: { rows: { v: number; name: string; bits: number }[]; sink: number; sinkCap: string; event: boolean };
  sum: { p: number; transform: string };
  symex: { expr: string; paths: number; verdict: string } | null;
  route: { method: string; path: string; framework: string; line: number; mw: number; checks: number };
  findings: Finding[];
  verify: { status: string; backend: string; level: string; prims: { n: string; on: boolean }[]; differential: boolean; exit: number | null; triggered: boolean };
  console: string;
};
type StageMeta = { id: string; name: string; src: string; href: string };
export type HowData = { caps: string[]; payload: string; marker: string; benign: string; version: string; stages: StageMeta[]; v: Record<Variant, V> };

// ── Look ─────────────────────────────────────────────────────────────────────
type Role = "fg" | "dim" | "faint" | "box" | "kw" | "str" | "fn" | "num" | "cmt" | "hot" | "bad" | "ok" | "san" | "sel" | "ink";
const HEX: Record<Role, string> = {
  fg: "#e7e2d6", dim: "#8d929b", faint: "#555b64", box: "#3b414a", kw: "#8fb4ff", str: "#e6c07b", fn: "#ffffff",
  num: "#c6a8ff", cmt: "#6c7480", hot: "#ff8656", bad: "#ff4d3d", ok: "#5fe0a5", san: "#ffd166", sel: "#ffffff", ink: "#0a0b0e",
};
const RGB = Object.fromEntries(Object.entries(HEX).map(([k, h]) => [k, [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))])) as Record<Role, number[]>;
const LH = 1.5; // line height, in font sizes

// ── Grid: what a view wants on screen ────────────────────────────────────────
type Cell = { k: string; ch: string; c: number; r: number; role: Role; from?: string; d?: number; e?: "type" | "fade" };
type Box = { k: string; c0: number; r0: number; c1: number; r1: number; role: Role; a: number };
type TOpt = { k?: string; from?: (i: number) => string | undefined; d?: number; dd?: number; e?: "type" | "fade" };

class Grid {
  cells: Cell[] = [];
  boxes: Box[] = [];
  w = 0;
  h = 0;
  minW = 0;
  minH = 0;
  constructor(public ns: string) {}
  t(c: number, r: number, s: string, role: Role, o: TOpt = {}) {
    let i = 0;
    for (const ch of s) {
      if (ch !== " ") {
        const k = o.k ? `${o.k}:${i}` : `${this.ns}:${c + i}:${r}`;
        this.cells.push({ k, ch, c: c + i, r, role, from: o.from?.(i), d: o.d !== undefined ? o.d + (o.dd ?? 0) * i : undefined, e: o.e });
      }
      i++;
    }
    this.w = Math.max(this.w, c + i);
    this.h = Math.max(this.h, r + 1);
    return c + i;
  }
  box(k: string, c0: number, r0: number, c1: number, r1: number, role: Role, a = 0.14) {
    this.boxes.push({ k, c0, r0, c1, r1, role, a });
  }
}

// ── Source helpers ───────────────────────────────────────────────────────────
type Src = { v: V; lines: string[]; starts: number[]; role: Role[] };
const KW = new Set(["import", "from", "def", "return", "if", "not", "else", "and", "or", "in", "for", "while", "True", "False", "None"]);
function highlight(code: string): Role[] {
  const role: Role[] = new Array(code.length).fill("fg");
  const re = /("[^"\n]*"|'[^'\n]*')|(#.*)|(@[\w.]+)|([A-Za-z_]\w*)|(\d+)/g;
  let m: RegExpExecArray | null;
  let prev = "";
  while ((m = re.exec(code))) {
    const a = m.index, b = a + m[0].length;
    let r: Role = "fg";
    if (m[1]) r = "str";
    else if (m[2]) r = "cmt";
    else if (m[3]) r = "kw";
    else if (m[4]) {
      const w = m[4];
      if (w === "True" || w === "False" || w === "None") r = "num";
      else if (KW.has(w)) r = "kw";
      else if (prev === "def" || code[b] === "(") r = "fn";
      prev = w;
    } else if (m[5]) r = "num";
    for (let i = a; i < b; i++) role[i] = r;
  }
  return role;
}
function mkSrc(v: V): Src {
  const lines = v.code.replace(/\n+$/, "").split("\n");
  const starts: number[] = [];
  let o = 0;
  for (const l of lines) { starts.push(o); o += l.length + 1; }
  return { v, lines, starts, role: highlight(v.code) };
}
function lc(S: Src, byte: number): [number, number] {
  let l = 0;
  while (l + 1 < S.starts.length && S.starts[l + 1]! <= byte) l++;
  return [l, byte - S.starts[l]!];
}
const sk = (S: Src, byte: number) => { const [l, c] = lc(S, byte); return `L${l}:${c}`; };
/** Write source bytes [a, b) at (c, r), keyed so they fly from wherever they are. */
function src(g: Grid, S: Src, c: number, r: number, a: number, b: number, role?: Role, d?: number) {
  const s = S.v.code.slice(a, b).split("\n")[0]!;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (ch === " ") continue;
    g.cells.push({ k: sk(S, a + i), ch, c: c + i, r, role: role ?? S.role[a + i]!, d });
  }
  g.w = Math.max(g.w, c + s.length);
  g.h = Math.max(g.h, r + 1);
  return c + s.length;
}
function find(code: string, needle: string, from = 0): Span {
  const i = code.indexOf(needle, from);
  return i < 0 ? [0, 0] : [i, i + needle.length];
}
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, Math.max(1, n - 1)) + "…" : s);
const bin = (n: number, sep = " ") => { const s = (n >>> 0).toString(2).padStart(24, "0"); return [0, 4, 8, 12, 16, 20].map((i) => s.slice(i, i + 4)).join(sep); };
const hex6 = (n: number) => "0x" + (n >>> 0).toString(16).toUpperCase().padStart(6, "0");

// ── Engine ───────────────────────────────────────────────────────────────────
type Glyph = {
  k: string; ch: string; role: Role;
  fx: number; fy: number; fs: number; fa: number; fc: number[];
  tx: number; ty: number; ts: number; ta: number; tc: number[];
  t0: number; dur: number; arc: number;
  scr: number; dying: boolean;
};
type Cam = { ox: number; oy: number; fs: number; cw: number; lh: number; avail: { x: number; y: number; w: number; h: number }; contentH: number };

const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 1000) / 1000; };
const DIGITS = "0123456789";
const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const SYMS = "#$%&*+-/<=>?@^_~|";

export function mount(root: HTMLElement) {
  const D: HowData = JSON.parse(root.querySelector("#how-data")!.textContent!);
  const stageEl = root.querySelector<HTMLElement>("[data-screen]")!;
  const canvas = root.querySelector<HTMLCanvasElement>("canvas")!;
  const ctx = canvas.getContext("2d")!;
  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const mono = getComputedStyle(root).getPropertyValue("--font-mono").trim() || "ui-monospace, Menlo, monospace";

  let W = 0, H = 0, DPR = 1, CR = 0.6;
  const glyphs = new Map<string, Glyph>();
  const boxes = new Map<string, Box & { fa: number; t0: number; px: number[]; tpx: number[] }>();
  let cam: Cam = { ox: 0, oy: 0, fs: 14, cw: 8.4, lh: 22.4, avail: { x: 0, y: 0, w: 0, h: 0 }, contentH: 0 };
  let scroll = 0, scrollT = 0;
  let flash = { t: -9, role: "bad" as Role };
  let shake = -9;

  const now = () => performance.now() / 1000;

  function measure() {
    ctx.font = `100px ${mono}`;
    CR = ctx.measureText("M").width / 100 || 0.6;
  }

  function availRect() {
    const r = stageEl.getBoundingClientRect();
    const vis = [...root.querySelectorAll<HTMLElement>("[data-top]")].filter((e) => !e.hidden && e.offsetParent && getComputedStyle(e).display !== "none");
    // On wide screens the request panel sits to the left of the code instead of above it.
    const side = vis.filter((e) => e.dataset.top === "side" && getComputedStyle(e).getPropertyValue("--side").trim() === "1");
    const top = vis.filter((e) => !side.includes(e)).reduce((m, e) => Math.max(m, e.getBoundingClientRect().bottom - r.top), 0);
    const rail = $<HTMLElement>("[data-rail]")!.getBoundingClientRect();
    const pad = W < 700 ? 12 : 40;
    const left = side.reduce((m, e) => Math.max(m, e.getBoundingClientRect().right - r.left + 40), pad);
    return { x: left, y: top + 14, w: W - left - pad, h: rail.top - r.top - top - 26 };
  }

  function fit(g: Grid): Cam {
    const avail = availRect();
    const gw = Math.max(g.w, g.minW, 1), gh = Math.max(g.h, g.minH, 1);
    const max = W < 700 ? 15 : 19;
    let fs = Math.min(max, avail.w / (gw * CR), avail.h / (gh * LH));
    fs = Math.max(fs, W < 700 ? 9.5 : 10);
    const cw = fs * CR, lh = fs * LH;
    const contentH = gh * lh;
    const ox = avail.x + Math.max(0, (avail.w - gw * cw) / 2);
    const oy = avail.y + Math.max(0, (avail.h - contentH) / 2);
    return { ox, oy, fs, cw, lh, avail, contentH };
  }

  /** Move every glyph to where `g` wants it. */
  function show(g: Grid, o: { dur?: number; stagger?: number } = {}) {
    const t = now();
    const dur = reduce ? 0 : o.dur ?? 0.9;
    const stag = reduce ? 0 : o.stagger ?? 0.35;
    cam = fit(g);
    const maxScroll = Math.max(0, cam.contentH - cam.avail.h);
    scrollT = Math.min(scrollT, maxScroll);
    const seen = new Set<string>();
    const gh = Math.max(g.h, 1);
    for (const c of g.cells) {
      seen.add(c.k);
      const x = cam.ox + c.c * cam.cw, y = cam.oy + c.r * cam.lh;
      const d = c.d !== undefined ? (reduce ? 0 : c.d) : stag * (c.r / gh) + stag * 0.25 * hash(c.k);
      let gl = glyphs.get(c.k);
      const col = RGB[c.role];
      if (gl) {
        gl.dying = false;
        const cur = state(gl, t);
        const moved = Math.abs(cur.x - x) + Math.abs(cur.y - y) + Math.abs(cur.s - cam.fs) > 0.5;
        Object.assign(gl, { fx: cur.x, fy: cur.y, fs: cur.s, fa: cur.a, fc: cur.c, tx: x, ty: y, ts: cam.fs, ta: 1, tc: col, t0: t + (moved ? d : 0), dur: moved ? dur : 0.25, arc: moved ? (hash(c.k) - 0.5) * 0.5 : 0, role: c.role });
        if (gl.ch !== c.ch) { gl.ch = c.ch; gl.scr = t + (moved ? d : 0) + (reduce ? 0 : 0.18); }
        continue;
      }
      const from = c.from ? glyphs.get(c.from) : undefined;
      if (from) {
        const cur = state(from, t);
        gl = { k: c.k, ch: c.ch, role: c.role, fx: cur.x, fy: cur.y, fs: cur.s, fa: Math.max(cur.a, 0.6), fc: cur.c, tx: x, ty: y, ts: cam.fs, ta: 1, tc: col, t0: t + d, dur, arc: (hash(c.k) - 0.5) * 0.6, scr: 0, dying: false };
      } else {
        const typed = c.e !== "fade";
        gl = { k: c.k, ch: c.ch, role: c.role, fx: x, fy: y + (typed ? 0 : cam.lh * 0.3), fs: cam.fs, fa: 0, fc: col, tx: x, ty: y, ts: cam.fs, ta: 1, tc: col, t0: t + d, dur: typed ? 0.01 : 0.45, arc: 0, scr: typed && !reduce ? t + d + 0.12 : 0, dying: false };
      }
      glyphs.set(c.k, gl);
    }
    for (const gl of glyphs.values()) {
      if (seen.has(gl.k) || gl.dying) continue;
      const cur = state(gl, t);
      Object.assign(gl, { fx: cur.x, fy: cur.y, fs: cur.s, fa: cur.a, fc: cur.c, ty: cur.y + cam.lh * 0.35, tx: cur.x, ts: cur.s, ta: 0, tc: cur.c, t0: t + (reduce ? 0 : 0.12 * hash(gl.k)), dur: reduce ? 0 : 0.35, arc: 0, dying: true });
    }
    const bseen = new Set<string>();
    for (const b of g.boxes) {
      bseen.add(b.k);
      const px = [cam.ox + b.c0 * cam.cw - cam.cw * 0.35, cam.oy + b.r0 * cam.lh - cam.lh * 0.12, cam.ox + b.c1 * cam.cw + cam.cw * 0.35, cam.oy + b.r1 * cam.lh + cam.lh * 0.02];
      const old = boxes.get(b.k);
      const cur = old ? boxState(old, t) : null;
      boxes.set(b.k, { ...b, fa: cur ? cur.a : 0, px: cur ? cur.px : px, tpx: px, t0: t + (old ? 0 : reduce ? 0 : 0.25) });
    }
    for (const [k, b] of boxes) if (!bseen.has(k)) { const cur = boxState(b, t); boxes.set(k, { ...b, fa: cur.a, a: 0, px: cur.px, tpx: cur.px, t0: t }); }
  }

  function state(gl: Glyph, t: number) {
    const p = gl.dur <= 0 ? (t >= gl.t0 ? 1 : 0) : Math.min(1, Math.max(0, (t - gl.t0) / gl.dur));
    const e = ease(p);
    const dx = gl.tx - gl.fx, dy = gl.ty - gl.fy;
    const bow = Math.sin(Math.PI * e) * gl.arc;
    return {
      x: lerp(gl.fx, gl.tx, e) - dy * bow,
      y: lerp(gl.fy, gl.ty, e) + dx * bow * 0.35,
      s: lerp(gl.fs, gl.ts, e),
      a: lerp(gl.fa, gl.ta, gl.ta > gl.fa ? Math.min(1, p * 3) : e),
      c: [0, 1, 2].map((i) => lerp(gl.fc[i]!, gl.tc[i]!, e)) as [number, number, number],
      p,
    };
  }
  function boxState(b: Box & { fa: number; t0: number; px: number[]; tpx: number[] }, t: number) {
    const p = reduce ? 1 : Math.min(1, Math.max(0, (t - b.t0) / 0.5));
    const e = ease(p);
    return { a: lerp(b.fa, b.a, e), px: b.px.map((v, i) => lerp(v, b.tpx[i]!, e)) };
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  let lastFont = "";
  function frame() {
    const t = now();
    scroll += (scrollT - scroll) * 0.18;
    const sx = t - shake < 0.35 ? Math.sin(t * 90) * 4 * (1 - (t - shake) / 0.35) : 0;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // A faint cell grid: the terminal's paper.
    ctx.fillStyle = "rgba(255,255,255,0.045)";
    const g0x = cam.ox % cam.cw, g0y = (cam.oy - scroll) % cam.lh;
    const stepX = cam.cw * 2;
    for (let y = g0y; y < H; y += cam.lh) for (let x = g0x; x < W; x += stepX) ctx.fillRect(Math.round(x), Math.round(y + cam.lh * 0.5), 1, 1);
    ctx.save();
    ctx.translate(sx, -scroll);
    for (const [k, b] of boxes) {
      const s = boxState(b, t);
      if (s.a <= 0.002) { if (b.a === 0 && t - b.t0 > 0.6) boxes.delete(k); continue; }
      const [x0, y0, x1, y1] = s.px as [number, number, number, number];
      const c = RGB[b.role];
      ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${s.a})`;
      ctx.beginPath();
      ctx.roundRect(x0, y0, x1 - x0, y1 - y0, 4);
      ctx.fill();
    }
    ctx.textBaseline = "top";
    lastFont = "";
    for (const [k, gl] of glyphs) {
      const s = state(gl, t);
      if (gl.dying && s.p >= 1) { glyphs.delete(k); continue; }
      if (s.a < 0.01) continue;
      const fs = Math.round(s.s * 4) / 4;
      const f = `${fs}px ${mono}`;
      if (f !== lastFont) { ctx.font = f; lastFont = f; }
      let ch = gl.ch;
      if (t < gl.scr) {
        const set = /\d/.test(ch) ? DIGITS : /[a-z]/i.test(ch) ? LETTERS : SYMS;
        ch = set[Math.floor(Math.random() * set.length)]!;
      }
      ctx.fillStyle = `rgba(${s.c[0] | 0},${s.c[1] | 0},${s.c[2] | 0},${s.a})`;
      ctx.fillText(ch, s.x, s.y + s.s * 0.3);
    }
    ctx.restore();
    if (t - flash.t < 0.6) {
      const c = RGB[flash.role];
      const a = 0.22 * (1 - (t - flash.t) / 0.6);
      const gr = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
      gr.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},0)`);
      gr.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},${a})`);
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, W, H);
    }
    requestAnimationFrame(frame);
  }

  function resize() {
    const r = stageEl.getBoundingClientRect();
    W = r.width; H = r.height;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    measure();
  }

  // ── State ──────────────────────────────────────────────────────────────────
  let variant: Variant = "vuln";
  let payload = "cat";
  let trace: Trace = request(payload, variant);
  let everPwned = false;
  const S = () => mkSrc(D.v[variant]);
  const narrow = () => W < 720;

  // ── Views ──────────────────────────────────────────────────────────────────

  /** app.py, optionally with the live trace of one request under its lines. */
  function codeView(ns: string, withTrace: boolean): Grid {
    const g = new Grid(ns);
    const s = S();
    const Wd = narrow() ? 44 : 74;
    g.minW = Wd;
    g.minH = withTrace ? 30 : 0;
    const tr = trace;
    const notes = new Map<number, { s: string; role: Role; k: string }[]>();
    const add = (line: number, s2: string, role: Role, k: string) => { const a = notes.get(line) ?? []; a.push({ s: s2, role, k }); notes.set(line, a); };
    if (withTrace) {
      const L = (needle: string) => lc(s, find(s.v.code, needle)[0])[0];
      const lDef = L("def thumb("), lIf = L("name = name +"), lSafe = L("safe ="), lRet = L('return "convert'), lRun = L("subprocess.run(cmd");
      if (tr.status === 404) {
        add(lDef, `↳ 404 Not Found  ${tr.why404}`, "san", "t404");
      } else {
        add(lDef, `↳1 name = ${pyRepr(tr.name)}`, "cmt", "t1");
        add(lIf, tr.appended ? `↳2 name = ${pyRepr(tr.named)}` : "↳2 already ends in .jpg, skipped", "cmt", "t2");
        add(lSafe, `↳3 safe = ${pyRepr(tr.safe)}`, tr.safe !== tr.named ? "san" : "cmt", "t3");
        add(lRet, `↳4 return ${pyRepr(tr.cmd)}`, "cmt", "t4");
        add(lRun, `↳5 /bin/sh -c ${pyRepr(tr.cmd)}`, "cmt", "t5");
        const run = tr.run!;
        const rows: { s: string; role: Role; tag: string; trole: Role }[] = [];
        const first = run.cmds[0];
        const walk = (cmds: typeof run.cmds, lvl: number) => cmds.forEach((c) => {
          const mine = c !== first;
          const label = (lvl ? "$( " : "") + (c.raw || c.argv.join(" ")) + (lvl ? " )" : "");
          const tag = !c.ran ? "skipped" : !mine ? (c.status ? `exit ${c.status}` : "ok") : c.status === 127 ? "not found" : "← yours, ran";
          rows.push({ s: label, role: !mine ? "fg" : c.status === 127 || !c.ran ? "san" : "bad", tag, trole: !mine ? "dim" : c.status === 127 || !c.ran ? "san" : "bad" });
          c.subs.forEach((r) => walk(r.cmds, lvl + 1));
        });
        walk(run.cmds, 0);
        if (run.comment) rows.push({ s: run.comment, role: "cmt", tag: "comment", trole: "dim" });
        rows.forEach((r, i) => add(lRun, `${i === rows.length - 1 ? "└" : "├"} ${r.s}\u0000${r.tag}\u0001${r.role}\u0002${r.trole}`, r.role, `t6${i}`));
        const outs = [...run.out.map((x) => ({ x, r: "fg" as Role })), ...run.err.filter((e) => e.startsWith("sh:")).map((x) => ({ x, r: "san" as Role }))].slice(0, 3);
        outs.forEach((o, i) => add(lRun, `$ ${o.x}`, o.r === "fg" ? (tr.pwned ? "bad" : "fg") : o.r, `t7${i}`));
      }
    }
    let r = 0;
    let blank = false;
    s.lines.forEach((line, li) => {
      const a = s.starts[li]!;
      const empty = !line.trim();
      if (empty && blank) return;
      blank = empty;
      src(g, s, 0, r, a, a + line.length);
      r++;
      for (const n of notes.get(li) ?? []) {
        const ind = Math.max(4, line.search(/\S/) + 2);
        if (n.s.includes("\u0000")) {
          const [body, rest] = n.s.split("\u0000") as [string, string];
          const [tag, roles] = rest.split("\u0001") as [string, string];
          const [r1, r2] = roles.split("\u0002") as [Role, Role];
          const room = Wd - ind - 3 - tag.length - 2;
          const c1 = g.t(ind + 3, r, clip(body, room), r1, { k: n.k, d: 0 });
          g.t(Math.max(c1 + 2, Wd - tag.length), r, tag, r2, { k: n.k + "g", d: 0 });
        } else {
          const ci = n.k.startsWith("t7") ? ind + 3 : ind;
          g.t(ci, r, clip(n.s, Wd - ci), n.role, { k: n.k, d: 0 });
        }
        r++;
      }
    });
    return g;
  }

  /** The tree-sitter tree, git-tree style, leaf text flown in from the code. */
  function astView(): Grid {
    const g = new Grid("ast");
    const s = S();
    type Row = { pre: string; n: AstNode; i: number };
    const rows: Row[] = [];
    let i = 0;
    const SKIP = new Set(["string_start", "string_end", "string_content"]);
    const kids = (n: AstNode): AstNode[] => n.c.flatMap((c) => (SKIP.has(c.k) ? [] : c.k === "dotted_name" ? kids(c) : [c]));
    const walk = (n: AstNode, pre: string, last: boolean, top: boolean) => {
      rows.push({ pre: top ? "" : pre + (last ? "└─ " : "├─ "), n, i: i++ });
      if (n.k === "string") return;
      const ks = kids(n);
      ks.forEach((c, j) => walk(c, top ? "" : pre + (last ? "   " : "│  "), j === ks.length - 1, false));
    };
    walk(s.v.ast, "", true, true);
    const nar = narrow();
    const thumbAt = rows.findIndex((x) => x.n.k === "decorated_definition");
    let cols: Row[][];
    if (nar) {
      // Phones: the route handler in full, the rest folded.
      const keep = rows.filter((x, j) => j === 0 || j >= thumbAt || x.pre.length === 3);
      cols = [keep];
    } else {
      const rest = rows.slice(thumbAt);
      const cut = rest.findIndex((x, j) => j > 8 && x.n.k === "expression_statement" && x.pre.length === 12);
      cols = W > 1100 && cut > 0 ? [rows.slice(0, thumbAt), rest.slice(0, cut), rest.slice(cut)] : [rows.slice(0, thumbAt), rest];
    }
    let c0 = 0;
    for (const col of cols) {
      let w = 0;
      col.forEach((row, r) => {
        const fold = nar && row.pre.length === 3 && row.i < thumbAt;
        let c = g.t(c0, r, row.pre, "box", { k: `ap${row.i}` });
        if (row.n.f && !nar) c = g.t(c, r, row.n.f + ": ", "faint", { k: `af${row.i}` });
        c = g.t(c, r, row.n.k + (fold ? " …" : ""), row.n.c.length && row.n.k !== "string" ? "dim" : "kw", { k: `ak${row.i}` });
        if (!fold && (row.n.c.length === 0 || row.n.k === "string") && row.n.b[1] > row.n.b[0]) {
          const [a, b] = row.n.b;
          c = src(g, s, c + 2, r, a, Math.min(b, a + 30));
        }
        w = Math.max(w, c);
      });
      c0 = w + 4;
    }
    return g;
  }

  /** Control flow, drawn like `git log --graph`. */
  function cfgView(step: number): Grid {
    const g = new Grid("cfg");
    const s = S();
    const v = s.v;
    const nar = narrow();
    const node = (fn: Fn, kind: string, n = 0) => v.cfg[fn].nodes.filter((x) => x.kind === kind)[n]!;
    const tag = (n: CfgNode) => {
      const l = n.labels[0];
      if (!l) return null;
      const m = /^(\w+)\((\w+)\)$/.exec(l);
      return m ? { s: `◀ ${m[1]!.toLowerCase()} ${m[2]}`, role: (m[1] === "Sink" ? "bad" : "ok") as Role } : null;
    };
    const draw = (fn: Fn, c0: number, r0: number) => {
      let r = r0;
      const put = (mark: string, mrole: Role, a: number, b: number, n: CfgNode | null, k: string) => {
        g.t(c0, r, mark, mrole, { k: `cm${k}` });
        src(g, s, c0 + 3, r, a, b);
        const tg = n && step > 0 ? tag(n) : null;
        if (tg) {
          if (nar) { r++; g.t(c0 + 3, r, tg.s, tg.role, { k: `ct${k}`, dd: 0.015, d: 0.2 }); }
          else g.t(c0 + 3 + (b - a) + 3, r, tg.s, tg.role, { k: `ct${k}`, dd: 0.015, d: 0.2 });
          g.box(`cb${k}`, c0 + 3, r - (nar ? 1 : 0), c0 + 3 + (b - a), r - (nar ? 1 : 0) + 1, tg.role, 0.13);
        }
        r++;
      };
      const pipe = (k: string, txt = "│", role: Role = "box") => { g.t(c0, r, txt, role, { k: `cp${k}` }); r++; };
      const entry = node(fn, "Entry");
      const def = find(v.code, `def ${fn}(`);
      const head: Span = [def[0] + 4, v.code.indexOf(")", def[0]) + 1];
      put("●", "dim", head[0], head[1], entry, `${fn}e`);
      pipe(`${fn}0`);
      if (fn === "thumb") {
        const ifn = node(fn, "If");
        const ca = find(v.code, ifn.cond ?? "if ", ifn.span[0]);
        const cs: Span = [ca[0] - 3, ca[1]];
        put("◆", "san", cs[0], cs[1], ifn, "if");
        g.t(c0, r, "├─T─╮", "box", { k: "cpT" }); r++;
        const asg = v.cfg.thumb.nodes.find((x) => x.kind === "Seq" && x.span[1] > x.span[0])!;
        g.t(c0, r, "│", "box", { k: "cpF0" });
        g.t(c0 + 4, r, "■", "fg", { k: "cmasg" });
        src(g, s, c0 + 7, r, asg.span[0], asg.span[1]);
        r++;
        g.t(c0, r, "F   │", "box", { k: "cpF" }); r++;
        g.t(c0, r, "├───╯", "box", { k: "cpJ" }); r++;
        const calls = v.cfg.thumb.nodes.filter((x) => x.kind === "Call");
        calls.forEach((n, j) => { put("■", "fg", n.span[0], n.span[1], n, `c${j}`); pipe(`c${j}`); });
        const ret = node(fn, "Return");
        put("■", "fg", ret.span[0], ret.span[1], ret, "ret");
      } else {
        const call = node(fn, "Call");
        put("■", "fg", call.span[0], call.span[1], call, "bc");
        pipe("bc");
        const ret = node(fn, "Return");
        put("■", "fg", ret.span[0], ret.span[1], ret, "bret");
      }
      pipe(`${fn}x`);
      g.t(c0, r, "○", "dim", { k: `cx${fn}` });
      g.t(c0 + 3, r, "exit", "faint", { k: `cxt${fn}` });
      return r + 1;
    };
    const r1 = draw("thumb", 0, 0);
    if (nar) draw("build_cmd", 0, r1 + 1);
    else draw("build_cmd", g.w + 6, 0);
    return g;
  }

  /** SSA, per function. `sum` folds build_cmd into its summary. */
  function ssaView(sum: boolean): Grid {
    const g = new Grid("ssa");
    const s = S();
    const v = s.v;
    const nar = narrow();
    const code = v.code;
    const at = (needle: string, from = 0) => find(code, needle, from);
    const thumbAt = at("def thumb(")[0];
    // Where each SSA value's source name lives.
    const nameSpan: Record<string, Span> = {
      "thumb:1": at("name", at("def thumb(")[1] - 1),
      "thumb:0": at("name", at("if not")[1] + 10),
      "thumb:13": at("cmd", thumbAt),
      "build_cmd:0": at("name", at("def build_cmd(")[0]),
      "build_cmd:5": at("safe"),
    };
    const calleeSpan = (callee: string, from: number): Span => at(callee + "(", from).map((x, i) => (i ? x - 1 : x)) as Span;
    const opsOf = (ins: Ins) => {
      const get = (p: string) => ins.ops.find((o) => o.startsWith(p + "="))?.slice(p.length + 1).replace(/^\[|\]$/g, "");
      return { callee: get("callee") ?? "?", arg0: get("arg0") ?? "" };
    };
    let r = 0;
    const lineFor = (fn: Fn, c0: number) => {
      const blocks = v.ssa[fn];
      const head = at(`def ${fn}(`);
      const pname = fn === "thumb" ? "thumb:1" : "build_cmd:0";
      // header: fn(vN)
      src(g, s, c0, r, head[0] + 4, head[0] + 4 + fn.length);
      const pv = blocks[0]!.body.find((x) => x.op === "Param" && x.ops[0] === "0")!;
      g.t(c0 + fn.length, r, `(v${pv.v})`, "dim", { k: `sh${fn}` });
      r++;
      for (const b of blocks) {
        const lines: { s: string; name?: Span; callee?: Span; role?: Role }[] = [];
        for (const ins of [...b.phis, ...b.body]) {
          if (ins.op === "Param") { if (ins.ops[0] === "0") lines.push({ s: `v${ins.v} = param 0`, name: nameSpan[pname] }); continue; }
          if (ins.op === "Phi") { lines.push({ s: `v${ins.v} = φ(${ins.ops.join(", ")})`, name: nameSpan[`${fn}:${ins.v}`], role: "num" }); continue; }
          if (ins.op === "Call") {
            const { callee, arg0 } = opsOf(ins);
            const sp = calleeSpan(callee, fn === "thumb" ? thumbAt : 0);
            lines.push({ s: `v${ins.v} = call ${callee}(${arg0}${ins.ops.length > 3 ? ", …" : ""})`, name: ins.name ? nameSpan[`${fn}:${ins.v}`] : undefined, callee: sp });
            continue;
          }
          if (ins.op === "Const") { lines.push({ s: `v${ins.v} = const ${ins.ops[0]}` }); continue; }
          lines.push({ s: `v${ins.v} = ${ins.op.toLowerCase()} ${ins.ops.join(" ")}` });
        }
        const term = b.term.replace("branch ? -> ", "br ? → ").replace("goto ", "→ ").replace("return ", "ret ");
        lines.push({ s: term, role: "dim" });
        lines.forEach((ln, j) => {
          if (j === 0) g.t(c0 + 1, r, `B${b.id}`, "faint", { k: `sb${fn}${b.id}` });
          const c = c0 + 5;
          const m = /^(v\d+) = (call |φ|param|const )?(.*)$/.exec(ln.s);
          if (m && ln.callee) {
            let cc = g.t(c, r, `${m[1]} = call `, "fg", { k: `si${fn}${r}a` });
            const name = code.slice(ln.callee[0], ln.callee[1]);
            src(g, s, cc, r, ln.callee[0], ln.callee[1], "fn");
            cc += name.length;
            g.t(cc, r, ln.s.slice(ln.s.indexOf("(")), "fg", { k: `si${fn}${r}b` });
          } else {
            g.t(c, r, ln.s, ln.role ?? (m ? "fg" : "dim"), { k: `si${fn}${r}` });
          }
          if (ln.name && !nar) src(g, s, c0 + 40, r, ln.name[0], ln.name[1], "cmt");
          r++;
        });
      }
    };
    lineFor("thumb", 0);
    r++;
    if (!sum) {
      lineFor("build_cmd", 0);
    } else {
      const head = at("def build_cmd(");
      src(g, s, 0, r, head[0] + 4, head[0] + 13);
      g.t(9, r, "  summary", "dim", { k: "sumh", d: 0.3 });
      r++;
      g.t(5, r, `p${v.sum.p} → ret`, "fg", { k: "sum1", d: 0.5, dd: 0.02 });
      g.t(nar ? 5 : 18, nar ? r + 1 : r, v.sum.transform, "ok", { k: "sum2", d: 0.8, dd: 0.02 });
      if (nar) r++;
      r += 2;
      g.t(0, r, "order", "faint", { k: "ord0", d: 1.1 });
      g.t(7, r, "build_cmd → thumb", "dim", { k: "ord1", d: 1.2, dd: 0.02 });
      g.t(26, r, nar ? "" : "callees first", "faint", { k: "ord2", d: 1.5 });
      const callRow = g.cells.find((c) => /^sithumb\d+a:/.test(c.k));
      if (callRow) g.box("sumcall", 5, callRow.r, 29, callRow.r + 1, "ok", 0.12);
    }
    return g;
  }

  /** Nyx's 24 capability bits per SSA value, and the sink check. */
  function taintView(step: number): Grid {
    const g = new Grid("tnt");
    const v = S().v;
    const nar = narrow();
    const T = v.taint;
    const rows = [T.rows.find((x) => x.v === 1)!, T.rows.find((x) => x.v === 0)!, T.rows.find((x) => x.v === 13)!];
    const after = rows[2]!.bits;
    const sink = T.sink;
    const and = after & sink;
    const L = 12; // label width
    const B = L; // bits column
    const N = B + 30; // notes column
    const bitCol = (bit: number) => B + (23 - bit) + Math.floor((23 - bit) / 4);
    const sanBit = D.caps.indexOf(v.san === "html.escape" ? "HTML_ESCAPE" : "SHELL_ESCAPE");
    const sinkBit = D.caps.indexOf(T.sinkCap);
    g.t(B, 0, "23", "faint", { k: "tb23" });
    g.t(B + 27, 0, "0", "faint", { k: "tb0" });
    g.t(nar ? 0 : N, nar ? 9 : 0, `cap bits · ${hex6(rows[0]!.bits)} = 12 dangers`, "faint", { k: "tbh", d: 0.2 });
    const label = (r: number, s: string, role: Role, k: string) => g.t(0, r, s, role, { k });
    label(1, `v1  name`, "fg", "tl1");
    label(2, `v0  name`, "fg", "tl0");
    label(3, `v13 cmd`, "fg", "tl13");
    const bitsRow = (r: number, val: number, k: string, from: string | null, d: number, role: Role) => {
      const s = bin(val);
      let bi = 0;
      for (let i = 0; i < s.length; i++) {
        const ch = s[i]!;
        if (ch === " ") continue;
        const bit = 23 - bi;
        const on = ch === "1";
        g.cells.push({ k: `${k}:${bit}`, ch, c: B + i, r, role: on ? role : "faint", from: from ? `${from}:${bit}` : undefined, d: d + (reduce ? 0 : 0.02 * (23 - bit) * 0.5) });
        bi++;
      }
      g.w = Math.max(g.w, B + s.length);
    };
    const note = (r: number, s: string, role: Role, k: string, d = 0.3) => {
      if (nar) return;
      g.t(N, r, s, role, { k, d, dd: 0.012 });
    };
    if (step >= 1) { bitsRow(1, rows[0]!.bits, "b1", null, 0, "bad"); note(1, `source · ${D.v[variant].route.path} route param`, "hot", "n1"); }
    if (step >= 2) { bitsRow(2, rows[1]!.bits, "b0", "b1", 0, "bad"); note(2, "φ joins both branches: B1 ∪ B2", "dim", "n0"); }
    if (step >= 3) {
      const shown = step >= 4 ? after : rows[1]!.bits;
      bitsRow(3, shown, "b13", "b0", 0, "bad");
      if (step < 4) note(3, "via build_cmd summary", "dim", "n13");
    }
    if (step >= 4) {
      g.box("strip", bitCol(sanBit), 3, bitCol(sanBit) + 1, 4, "ok", 0.3);
      note(3, `${v.sum.transform}`, "ok", "n13s", 0.1);
    }
    if (step >= 5) {
      g.t(0, 4, "─".repeat(B + 29), "box", { k: "tline", dd: 0.004 });
      label(5, "sink", "fg", "tls");
      bitsRow(5, sink, "bs", null, 0.1, "san");
      note(5, `subprocess.run(…, shell=True) needs ${T.sinkCap}`, "san", "ns");
    }
    if (step >= 6) {
      label(6, "v13 & sink", "fg", "tla");
      bitsRow(6, and, "ba", null, 0.15, and ? "bad" : "ok");
      g.box("andbit", bitCol(sinkBit), 3, bitCol(sinkBit) + 1, 7, and ? "bad" : "ok", 0.18);
    }
    if (step >= 7) {
      const verdict = and ? `${hex6(and)} ≠ 0  ⇒  taint event at line 19` : `${hex6(and)} = 0  ⇒  no event, the flow is safe`;
      g.t(nar ? 0 : N, nar ? 10 : 6, verdict, and ? "bad" : "ok", { k: "tv", dd: 0.015 });
      // Arrows to the two bits that decide everything.
      const c1 = bitCol(1), c2 = bitCol(2);
      g.t(c2, 7, "│", "box", { k: "ta1" });
      g.t(c2, 8, "└── SHELL_ESCAPE", "san", { k: "ta3", dd: 0.01 });
      g.t(c1, 7, "└─ HTML_ESCAPE", variant === "vuln" ? "ok" : "dim", { k: "ta4", dd: 0.01 });
    }
    g.minH = nar ? 12 : 10;
    g.minW = nar ? 0 : 80;
    return g;
  }

  /** The symbolic value that reaches the sink. */
  function symexView(step: number): Grid {
    const g = new Grid("sym");
    const v = S().v;
    const sy = v.symex;
    if (!sy) {
      g.t(0, 0, "symex", "faint", { k: "sy0" });
      g.t(0, 2, "no taint event to explain", "ok", { k: "sy1", dd: 0.015 });
      g.t(0, 3, "nothing to solve", "dim", { k: "sy2", dd: 0.015, d: 0.4 });
      return g;
    }
    type Ex = { t: string; c: Ex[] };
    const parse = (s: string): Ex => {
      let i = 0;
      const node = (): Ex => {
        while (s[i] === " ") i++;
        let name = "";
        while (i < s.length && !"(),".includes(s[i]!)) name += s[i++];
        const out: Ex = { t: name.trim(), c: [] };
        if (s[i] === "(") {
          i++;
          if (out.t === "sym") { let a = ""; while (i < s.length && s[i] !== ")") a += s[i++]; i++; return { t: `sym(${a})`, c: [] }; }
          while (i < s.length && s[i] !== ")") { out.c.push(node()); if (s[i] === ",") i++; }
          i++;
        }
        return out;
      };
      return node();
    };
    const ex = parse(sy.expr);
    g.t(0, 0, "v14 =", "dim", { k: "syv" });
    let r = 0;
    const walk = (n: Ex, pre: string, last: boolean, top: boolean) => {
      const hot = n.t === "htmlEscape" || n.t === "shellQuote" || /^sym\(v2\)$/.test(n.t);
      g.t(0, r, top ? "" : pre + (last ? "└─ " : "├─ "), "box", { k: `syp${r}` });
      g.t(top ? 6 : pre.length + 3, r, n.t, n.c.length ? "fn" : hot ? "bad" : "dim", { k: `syt${r}`, d: 0.1 + r * 0.08 });
      if (n.t === "htmlEscape" && step >= 1) g.t(pre.length + 3 + n.t.length + 2, r, "escapes < > & \" '  ·  not ; $ ` |", "san", { k: "syh", d: 0.2, dd: 0.01 });
      r++;
      n.c.forEach((c, j) => walk(c, top ? "" : pre + (last ? "   " : "│  "), j === n.c.length - 1, false));
    };
    walk(ex, "", true, true);
    r++;
    if (step >= 1) {
      g.t(0, r, `paths explored`, "faint", { k: "syk1" }); g.t(19, r, String(sy.paths), "fg", { k: "syv1", d: 0.2 }); r++;
      g.t(0, r, `endswith(".jpg")`, "faint", { k: "syk2" }); g.t(19, r, "true and false both reach the sink", "dim", { k: "syv2", d: 0.3, dd: 0.01 }); r++;
      g.t(0, r, `verdict`, "faint", { k: "syk3" }); g.t(19, r, sy.verdict, "bad", { k: "syv3", d: 0.5, dd: 0.03 }); r++;
    }
    return g;
  }

  function exposureView(step: number): Grid {
    const g = new Grid("exp");
    const s = S();
    const v = s.v;
    const rt = find(v.code, "@app.route(");
    src(g, s, 0, 0, rt[0], v.code.indexOf("\n", rt[0]));
    const def = find(v.code, "def thumb(");
    src(g, s, 0, 1, def[0], v.code.indexOf("\n", def[0]));
    const rows: [string, string, Role][] = [
      ["method", v.route.method.toUpperCase(), "fg"],
      ["framework", v.route.framework.toLowerCase(), "fg"],
      ["auth checks", String(v.route.checks), v.route.checks ? "fg" : "bad"],
      ["middleware", String(v.route.mw), v.route.mw ? "fg" : "bad"],
    ];
    rows.forEach(([k, val, role], i) => {
      g.t(2, 3 + i, k, "faint", { k: `ek${i}`, d: 0.2 + i * 0.12 });
      g.t(16, 3 + i, val, role, { k: `ev${i}`, d: 0.3 + i * 0.12 });
    });
    if (step >= 1) {
      g.t(2, 8, "⇒ anyone on the internet can call it", "hot", { k: "ex1", dd: 0.012 });
      g.t(2, 9, "exposure +10", "san", { k: "ex2", d: 0.5, dd: 0.02 });
    }
    return g;
  }

  function rankView(step: number): Grid {
    const g = new Grid("rnk");
    const v = S().v;
    const f = v.findings[0]!;
    g.t(0, 0, f.rule, "fg", { k: "rr" });
    g.t(Math.max(f.rule.length + 2, 30), 0, `${f.sev} · ${f.conf}`, f.sev === "High" ? "bad" : "san", { k: "rs" });
    const LBL: Record<string, string> = { severity: "severity", analysis_kind: "analysis", evidence: "evidence", exposure: "exposure", confidence: "confidence" };
    const parts = f.parts.filter((p) => p.n);
    let total = 0;
    parts.forEach((p, i) => {
      if (step < i + 1) return;
      total += p.n;
      g.t(2, 2 + i, LBL[p.k] ?? p.k, "dim", { k: `rk${i}` });
      g.t(16, 2 + i, String(p.n).padStart(3), "fg", { k: `rn${i}` });
      if (p.note && !narrow()) g.t(22, 2 + i, p.note, "faint", { k: `rnt${i}`, d: 0.2 });
    });
    const after = parts.length + 1;
    if (step >= after) {
      g.t(2, 2 + parts.length, "─".repeat(17), "box", { k: "rl" });
      g.t(2, 3 + parts.length, "rank", "fg", { k: "rtl" });
      g.t(16, 3 + parts.length, String(f.score).padStart(3), f.score >= 80 ? "bad" : "san", { k: "rtv" });
      g.box("rtb", 15, 3 + parts.length, 19, 4 + parts.length, f.score >= 80 ? "bad" : "san", 0.16);
    }
    if (step >= after + 1) {
      v.findings.slice(1).forEach((o, i) => {
        const r = 6 + parts.length + i;
        g.t(0, r, o.rule, "dim", { k: `ro${i}` });
        g.t(Math.max(o.rule.length + 2, 30), r, `${o.sev} · ${o.conf}`, "faint", { k: `ros${i}` });
        g.t(Math.max(o.rule.length + 2, 30) + `${o.sev} · ${o.conf}`.length + 3, r, String(o.score), "dim", { k: `rov${i}` });
      });
    }
    g.minH = 9;
    return g;
  }

  function proveView(step: number): Grid {
    const g = new Grid("prv");
    const v = S().v;
    const nar = narrow();
    const Wd = nar ? 44 : 70;
    const vf = v.verify;
    let r = 0;
    g.t(0, r, "sandbox", "faint", { k: "p0" });
    g.t(10, r, `${vf.backend} · ${vf.level}`, "fg", { k: "p1" });
    r++;
    let c = 10;
    vf.prims.forEach((p, i) => {
      const s = `${p.on ? "✓" : "·"} ${p.n}`;
      if (c + s.length > Wd) { r++; c = 10; }
      g.t(c, r, s, p.on ? "ok" : "faint", { k: `pp${i}`, d: 0.1 + i * 0.05 });
      c += s.length + 2;
    });
    r += 2;
    const block = (label: string, name: string, k: string, show: boolean) => {
      if (!show) return;
      const tr = request(name, variant);
      g.t(0, r, label, "faint", { k: `${k}l` });
      g.t(10, r, clip(`GET ${tr.url}`, Wd - 10), "fg", { k: `${k}u`, dd: 0.008 });
      r++;
      g.t(10, r, clip(`$ ${tr.cmd}`, Wd - 10), "dim", { k: `${k}c`, d: 0.25, dd: 0.008 });
      r++;
      const out = tr.run?.out[0];
      const hit = !!out && out.includes(D.marker);
      g.t(10, r, out ? clip(out, Wd - 10) : "(no output)", hit ? "bad" : "faint", { k: `${k}o`, d: 0.6, dd: 0.01 });
      if (hit) g.box(`${k}b`, 10, r, 10 + D.marker.length, r + 1, "bad", 0.2);
      if (!nar) g.t(Wd - 2, r, hit ? "marker seen" : "no marker", hit ? "bad" : "dim", { k: `${k}m`, d: 0.8 });
      r += 2;
    };
    block("control", D.benign, "pc", step >= 1);
    block("attack", D.payload, "pa", step >= 2);
    if (step >= 3) {
      const ok = vf.status === "Confirmed";
      g.t(0, r, "verdict", "faint", { k: "pv0" });
      g.t(10, r, ok ? "CONFIRMED" : vf.status.replace(/([a-z])([A-Z])/g, "$1 $2").toUpperCase(), ok ? "bad" : "ok", { k: "pv1", dd: 0.04 });
      g.t(ok ? 21 : 26, r, vf.differential ? "differential: attack ≠ control" : "", "dim", { k: "pv2", d: 0.4, dd: 0.01 });
      if (ok) g.box("pvb", 10, r, 19, r + 1, "bad", 0.18);
    }
    g.minW = Wd;
    g.minH = 12;
    return g;
  }

  function reportView(): Grid {
    const g = new Grid("rep");
    const v = S().v;
    const lines = v.console.replace(/\n+$/, "").split("\n");
    const nar = narrow();
    lines.forEach((ln, r) => {
      const role: Role = /✖/.test(ln) ? "bad" : /⚠/.test(ln) ? "san" : /^\S/.test(ln) && r > 0 && !ln.startsWith(".") ? "fg" : /Score|Source|Sink|Exposure/.test(ln) ? "dim" : ln.startsWith(".") ? "fg" : "dim";
      g.t(0, r, nar ? clip(ln, 46) : ln, r === 0 ? "faint" : role, { k: `rp${r}`, d: 0.08 * r, dd: 0.004 });
    });
    return g;
  }

  // ── Stages ─────────────────────────────────────────────────────────────────
  type Stage = { id: string; steps: number[]; build: (step: number) => Grid; stat: () => string };
  const STAGES: Stage[] = [
    { id: "play", steps: [0], build: () => codeView("play", true), stat: () => "" },
    { id: "parse", steps: [1400], build: () => astView(), stat: () => { let n = 0; const c = (x: AstNode) => { n++; x.c.forEach(c); }; c(S().v.ast); return `tree-sitter · ${n} nodes`; } },
    { id: "flow", steps: [900, 1500], build: (s) => cfgView(s), stat: () => { const v = S().v; return `${v.cfg.thumb.nodes.length + v.cfg.build_cmd.nodes.length} nodes · ${v.cfg.thumb.edges.length + v.cfg.build_cmd.edges.length} edges · 1 sink · 1 sanitizer`; } },
    { id: "ssa", steps: [1500], build: () => ssaView(false), stat: () => { const v = S().v; return `${v.ssa.thumb.length + v.ssa.build_cmd.length} blocks · ${v.ssa.thumb.reduce((a, b) => a + b.phis.length, 0)} φ`; } },
    { id: "summary", steps: [700, 1800], build: (s) => ssaView(s > 0), stat: () => `build_cmd: ${S().v.sum.transform}` },
    { id: "taint", steps: [500, 900, 900, 1000, 1100, 1000, 1300, 1500], build: (s) => taintView(s), stat: () => { const T = S().v.taint; const a = T.rows.find((x) => x.v === 13)!.bits & T.sink; return `${hex6(T.rows.find((x) => x.v === 13)!.bits)} & ${hex6(T.sink)} = ${hex6(a)}`; } },
    { id: "solve", steps: [900, 1500], build: (s) => symexView(s), stat: () => { const y = S().v.symex; return y ? `${y.paths} paths · ${y.verdict}` : "nothing to solve"; } },
    { id: "exposure", steps: [800, 1400], build: (s) => exposureView(s), stat: () => { const r = S().v.route; return `${r.method.toUpperCase()} ${r.path} · ${r.checks} auth checks`; } },
    { id: "rank", steps: [], build: (s) => rankView(s), stat: () => `rank ${S().v.findings[0]!.score}` },
    { id: "prove", steps: [900, 1500, 1800, 1500], build: (s) => proveView(s), stat: () => `${S().v.verify.status} · exit ${S().v.verify.exit ?? "–"}` },
    { id: "report", steps: [2200], build: () => reportView(), stat: () => `${S().v.findings.length} findings` },
    { id: "fix", steps: [0], build: () => codeView("fix", true), stat: () => "" },
  ];
  // Rank has one step per score part, then the total, then the other findings.
  const rankStage = STAGES.find((x) => x.id === "rank")!;
  const syncRankSteps = () => { rankStage.steps = [...S().v.findings[0]!.parts.filter((p) => p.n).map(() => 450), 1200, 1400]; rankStage.steps.unshift(500); };
  syncRankSteps();

  let cur = 0;
  let step = 0;
  let token = 0;
  let running = false;
  let auto = false;
  let montage = false;
  let rescanned: Variant | null = null;

  const sleep = (ms: number, tk: number) => new Promise<boolean>((res) => setTimeout(() => res(tk === token), reduce ? Math.min(ms, 300) : ms));

  function hud() {
    const m = D.stages[cur]!;
    root.dataset.stage = m.id;
    root.dataset.variant = variant;
    $("[data-n]")!.textContent = `${String(cur).padStart(2, "0")}/${String(STAGES.length - 1).padStart(2, "0")}`;
    $("[data-name]")!.textContent = m.name;
    const a = $<HTMLAnchorElement>("[data-src]")!;
    a.hidden = !m.href;
    if (m.href) { a.href = m.href; a.textContent = m.src + " ↗"; }
    $("[data-stat]")!.textContent = STAGES[cur]!.stat();
    root.querySelectorAll<HTMLButtonElement>("[data-stop]").forEach((b) => {
      const i = Number(b.dataset.stop);
      b.classList.toggle("on", i === cur);
      b.classList.toggle("done", i < cur);
      b.setAttribute("aria-current", i === cur ? "step" : "false");
    });
    $<HTMLElement>("[data-req]")!.hidden = !(m.id === "play" || m.id === "fix");
    $<HTMLElement>("[data-next-hint]")!.hidden = true;
  }

  async function go(i: number, o: { fast?: boolean } = {}) {
    cur = Math.max(0, Math.min(STAGES.length - 1, i));
    const tk = ++token;
    const st = STAGES[cur]!;
    if (st.id === "rank") syncRankSteps();
    if (st.id === "fix" && !request(input.value, "vuln").pwned) input.value = "x; id #";
    hud();
    if (st.id === "play" || st.id === "fix") updateTrace();
    history.replaceState(null, "", "#" + st.id);
    running = true;
    const n = Math.max(1, st.steps.length);
    for (step = 0; step < n; step++) {
      if (tk !== token) return;
      show(st.build(step), { dur: step === 0 ? 1.0 : 0.6, stagger: step === 0 ? 0.4 : 0.15 });
      afterShow(st.id, step);
      const wait = (st.steps[step] ?? 0) * (montage || o.fast ? 0.55 : 1);
      if (wait && !(await sleep(wait, tk))) return;
    }
    step = n - 1;
    running = false;
    if (st.id === "play" || st.id === "fix") return;
    $<HTMLElement>("[data-next-hint]")!.hidden = false;
    if (auto || montage) {
      if (!(await sleep(montage ? 900 : 1800, tk))) return;
      if (cur === STAGES.length - 2 && montage) {
        montage = false;
        rescanned = variant;
        go(STAGES.length - 1);
        if (variant === "fixed") flash = { t: now(), role: "ok" };
        return;
      }
      if (cur < STAGES.length - 1) go(cur + 1);
      else setAuto(false);
    }
  }

  function afterShow(id: string, s: number) {
    const t = now();
    if (id === "taint") {
      const T = S().v.taint;
      const and = T.rows.find((x) => x.v === 13)!.bits & T.sink;
      if (s === 6 && and) { flash = { t: t + 0.4, role: "bad" }; shake = t + 0.45; }
      if (s === 6 && !and) flash = { t: t + 0.4, role: "ok" };
    }
    if (id === "prove" && s === 3 && S().v.verify.status === "Confirmed") { flash = { t: t + 0.1, role: "bad" }; }
  }

  /** Complete the stage at once (first press), or move on (second). */
  function next() {
    if (running && STAGES[cur]!.steps.length > 1) {
      token++;
      running = false;
      const st = STAGES[cur]!;
      step = st.steps.length - 1;
      show(st.build(step), { dur: 0.5, stagger: 0.1 });
      $<HTMLElement>("[data-next-hint]")!.hidden = false;
      return;
    }
    if (cur < STAGES.length - 1) go(cur + 1);
  }
  const prev = () => { if (cur > 0) go(cur - 1); };

  function setAuto(on: boolean) {
    auto = on;
    $("[data-play]")!.setAttribute("aria-pressed", String(on));
    $("[data-play]")!.setAttribute("aria-label", on ? "Pause" : "Play");
    if (on && !running) next();
  }

  // ── The request you type ───────────────────────────────────────────────────
  const input = $<HTMLInputElement>("[data-in]")!;
  const goal = $<HTMLElement>("[data-goal]")!;
  function retrace(quick = true) {
    updateTrace();
    const st = STAGES[cur]!.id;
    if (st === "play" || st === "fix") show(codeView(st, true), { dur: quick ? 0.28 : 0.9, stagger: quick ? 0 : 0.3 });
  }
  function updateTrace() {
    payload = input.value;
    trace = request(payload, variant);
    $("[data-url]")!.textContent = trace.url.replace(/^\/thumb\//, "");
    const st = STAGES[cur]!.id;
    const injected = trace.injected.length > 0;
    root.dataset.pwned = String(trace.pwned);
    if (st === "play") {
      goal.textContent = trace.status === 404 ? "404: Flask won't match that path. Try again." : trace.pwned ? "You ran your own command on the server. Now watch Nyx find this without running anything." : injected ? "So close: the shell tried to run it, but the .jpg suffix got in the way." : "Make the server's shell run a command of yours.";
      if (trace.pwned && !everPwned) { everPwned = true; const t = now(); flash = { t, role: "bad" }; shake = t; }
    } else {
      const fs = D.v[variant].findings;
      const taint = fs.some((f) => f.rule.startsWith("taint"));
      goal.textContent =
        rescanned === variant
          ? taint
            ? `Nyx still flags it: ${fs[0]!.rule}, rank ${fs[0]!.score}.`
            : `Nyx agrees: the taint finding is gone${D.v[variant].verify.status === "Confirmed" ? "" : " and its exploit no longer fires"}. ${fs.length} weaker warning${fs.length === 1 ? "" : "s"} left, top rank ${Math.max(...fs.map((f) => f.score))}.`
          : variant === "vuln" ? "Your move: pick the escape build_cmd should use." : trace.pwned ? "Still broken." : "shlex.quote turns it all into one harmless word. Rescan to see Nyx agree.";
    }
  }
  input.addEventListener("input", () => retrace(true));
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); if (cur === 0) go(1); else rescan(); } });
  root.querySelectorAll<HTMLButtonElement>("[data-pre]").forEach((b) => b.addEventListener("click", () => {
    input.value = b.dataset.pre!;
    retrace(false);
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-san]").forEach((b) => b.addEventListener("click", () => choose(b.dataset.san as Variant)));
  function choose(k: Variant) {
    variant = k;
    root.querySelectorAll<HTMLButtonElement>("[data-san]").forEach((b) => { const on = b.dataset.san === k; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    retrace(false);
    hud();
  }
  function rescan() {
    montage = true;
    go(1);
  }
  $("[data-rescan]")!.addEventListener("click", rescan);
  $("[data-watch]")!.addEventListener("click", () => go(1));

  // ── Controls ───────────────────────────────────────────────────────────────
  $("[data-next]")!.addEventListener("click", next);
  $("[data-next-hint]")!.addEventListener("click", next);
  $("[data-prev]")!.addEventListener("click", prev);
  $("[data-play]")!.addEventListener("click", () => setAuto(!auto));
  root.querySelectorAll<HTMLButtonElement>("[data-stop]").forEach((b) => b.addEventListener("click", () => go(Number(b.dataset.stop))));
  let visible = true;
  new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; }, { threshold: 0.3 }).observe(stageEl);
  document.addEventListener("keydown", (e) => {
    if (!visible || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.activeElement === input) return;
    if (e.key === "ArrowRight") { e.preventDefault(); next(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); prev(); }
  });
  canvas.addEventListener("wheel", (e) => {
    const max = Math.max(0, cam.contentH - cam.avail.h);
    if (!max) return;
    e.preventDefault();
    scrollT = Math.max(0, Math.min(max, scrollT + e.deltaY));
  }, { passive: false });
  let ty0 = 0, s0 = 0;
  canvas.addEventListener("touchstart", (e) => { ty0 = e.touches[0]!.clientY; s0 = scrollT; }, { passive: true });
  canvas.addEventListener("touchmove", (e) => {
    const max = Math.max(0, cam.contentH - cam.avail.h);
    if (!max) return;
    scrollT = Math.max(0, Math.min(max, s0 + ty0 - e.touches[0]!.clientY));
  }, { passive: true });

  let rz = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(rz);
    rz = requestAnimationFrame(() => {
      resize();
      const st = STAGES[cur]!;
      show(st.build(step), { dur: 0, stagger: 0 });
    });
  }).observe(stageEl);

  // ── Start ──────────────────────────────────────────────────────────────────
  resize();
  const start = STAGES.findIndex((x) => x.id === location.hash.slice(1));
  input.value = payload;
  retrace(false);
  go(start > 0 ? start : 0);
  requestAnimationFrame(frame);
  void sh;
}
