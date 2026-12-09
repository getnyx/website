/**
 * The /how-it-works scene: one canvas, one night sky.
 *
 * Code characters fall into the syntax tree as stars, the stars collapse into
 * Nyx's control-flow graph, and the attacker's input is a comet carrying the
 * 24 capability bits. Every label, bit, score and verdict comes from the
 * JSON the page embeds (Nyx's captured output); this file only moves things.
 *
 * Structure: entities hold springs; `applyBeat` sets their targets for a
 * beat, `scripts[beat]` plays that beat's one-off moments (the comet, the
 * sandbox, counters), and `frame` draws everything.
 */

type Span = [number, number];
type Flat = { k: string; d: number; p: number; b: Span; leaf: boolean };
type CNode = { id: number; kind: string; code: string; ssa: string; line: number; span: Span; labels: string[] };
type Ex = { t: string; c: Ex[] };
type Fn = "thumb" | "build_cmd";
type Key = "vuln" | "fixed";
type Variant = {
  key: Key;
  code: string;
  ast: Flat[];
  cfg: Record<Fn, { nodes: CNode[]; edges: { s: number; t: number; k: string }[] }>;
  spans: { route: Span; source: Span; sanitizer: Span; sink: Span; thumb: Span; build: Span };
  san: string;
  sanBit: number;
  sinkBit: number;
  phi: string;
  summary: string;
  symex: { verdict: string; paths: number; tree: Ex } | null;
  findings: { rule: string; sev: string; conf: string; score: number; parts: { key: string; n: number }[] }[];
  verify: { status: string; triggered: boolean; sinkHit: boolean; exit: number | null; backend: string; differential: boolean; prims: { n: string; on: boolean }[]; rule: string };
  alias: { loc: string; vals: string[]; node: number }[];
  typed: string[];
  console: string;
  stats: string[];
  caps: { all: string; after: string; sink: string; and: string; event: boolean };
};
type Beat = { id: string; name: string; act: string; src: string; href: string };
type Data = { capShort: string[]; payload: string; marker: string; benign: string; beats: Beat[]; v: Record<Key, Variant> };

// ── Colour ─────────────────────────────────────────────────────────────────
const C = {
  ink: "#06060a", fg: "#ece6d8", dim: "#8b8577", hot: "#ff8656", src: "#7cc4ff", san: "#7fe0b2",
  sink: "#ffc45e", bad: "#ff4b3a", ssa: "#b8a1ff", str: "#c6db8e", kw: "#d1a8ff", pu: "#77715f", num: "#ffb38a", cm: "#5f594d",
};
const rgbCache = new Map<string, [number, number, number]>();
function rgb(hex: string): [number, number, number] {
  let r = rgbCache.get(hex);
  if (!r) {
    const n = parseInt(hex.slice(1), 16);
    r = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    rgbCache.set(hex, r);
  }
  return r;
}
const rgba = (hex: string, a: number) => { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${a < 0 ? 0 : a > 1 ? 1 : a})`; };
function mix(a: string, b: string, t: number, al = 1): string {
  const x = rgb(a), y = rgb(b);
  return `rgba(${Math.round(x[0] + (y[0] - x[0]) * t)},${Math.round(x[1] + (y[1] - x[1]) * t)},${Math.round(x[2] + (y[2] - x[2]) * t)},${al})`;
}

// ── Motion ─────────────────────────────────────────────────────────────────
/** A damped spring on one number. ζ < 1 overshoots a little, which reads as life. */
class S {
  v: number; t: number; vel = 0;
  constructor(v = 0, public k = 120, public z = 0.78) { this.v = v; this.t = v; }
  step(dt: number) {
    const c = 2 * Math.sqrt(this.k) * this.z;
    this.vel += ((this.t - this.v) * this.k - this.vel * c) * dt;
    this.v += this.vel * dt;
  }
  snap() { this.v = this.t; this.vel = 0; }
}
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

class Cancelled extends Error {}

// ── Entities ───────────────────────────────────────────────────────────────
type Ent = { x: S; y: S; a: S; wp: number; wa: number };
const ent = (x: number, y: number, a = 0, k = 110): Ent => ({ x: new S(x, k), y: new S(y, k), a: new S(a, 90, 1), wp: 0, wa: 0 });
type Glyph = Ent & { ch: string; hx: number; hy: number; leaf: number; col: string; m: S; seed: number };
type Star = Ent & { f: Flat; i: number; rx: number; ry: number; cx: number; cy: number; role: "" | "src" | "san" | "sink"; pat: boolean; to: { fn: Fn; id: number } | null };
type Node = Ent & { fn: Fn; n: CNode; wx: number; wy: number; rx: number; ry: number; role: "" | "src" | "san" | "sink"; sc: S };
type Edge = { fn: Fn; s: number; t: number; kind: string; a: S; w: number };
type Part = { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; col: string; drag: number; g: number };

export function mount(root: HTMLElement) {
  const raw = document.getElementById("how-data")?.textContent;
  const canvas = root.querySelector<HTMLCanvasElement>("[data-sky]");
  const stage = root.querySelector<HTMLElement>("[data-stage]");
  if (!raw || !canvas || !stage) return;
  const ctx0 = canvas.getContext("2d");
  if (!ctx0) return;
  const ctx: CanvasRenderingContext2D = ctx0;
  const D = JSON.parse(raw) as Data;
  const css = getComputedStyle(document.documentElement);
  const MONO = css.getPropertyValue("--font-mono").trim() || "ui-monospace, monospace";
  const SANS = css.getPropertyValue("--font-sans").trim() || "system-ui, sans-serif";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const $ = <T extends Element>(s: string) => root.querySelector<T>(s)!;
  const ui = {
    n: $<HTMLElement>("[data-n]"), act: $<HTMLElement>("[data-act]"), name: $<HTMLElement>("[data-name]"), stat: $<HTMLElement>("[data-stat]"),
    src: $<HTMLAnchorElement>("[data-src]"), intro: $<HTMLElement>("[data-intro]"), go: $<HTMLButtonElement>("[data-go]"), hint: $<HTMLElement>("[data-hint]"),
    console: $<HTMLElement>("[data-console]"), fix: $<HTMLElement>("[data-fix]"), play: $<HTMLButtonElement>("[data-play]"), restart: $<HTMLButtonElement>("[data-restart]"),
    ticks: [...root.querySelectorAll<HTMLButtonElement>("[data-tick]")], lenses: [...root.querySelectorAll<HTMLButtonElement>("[data-lens]")],
  };

  // ── State ────────────────────────────────────────────────────────────────
  let vk: Key = new URLSearchParams(location.search).has("fixed") ? "fixed" : "vuln";
  let V = D.v[vk];
  let beat = 0;
  let playing = false;
  let token = 0;
  let W = 0, H = 0, dpr = 1, portrait = false;
  let now = 0;
  const N = D.beats.length;

  // ── Layout (world units) ─────────────────────────────────────────────────
  const FS = 17, CW = FS * 0.6, LH = 26;
  let L = { TX: -110, ARM: 125, BX: 250, LX: 140, LY: -15, GY: -392 };
  const nodeXY = (fn: Fn, id: number): [number, number] => {
    const { TX, ARM, BX } = L;
    if (fn === "thumb") return ({ 0: [TX, -300], 2: [TX, -205], 3: [TX - ARM, -110], 4: [TX + ARM, -110], 5: [TX, -15], 6: [TX, 80], 7: [TX, 175], 1: [TX, 262] } as Record<number, [number, number]>)[id] ?? [TX, 0];
    return ({ 0: [BX, -205], 2: [BX, -110], 3: [BX, -15], 1: [BX, 72] } as Record<number, [number, number]>)[id] ?? [BX, 0];
  };
  const B = {
    code: [-275, -290, 275, 275], radial: [-330, -330, 330, 330],
    cfg: () => [L.TX - L.ARM - 110, -420, L.BX + 110, 290], sum: () => [L.TX - L.ARM - 110, -420, L.LX + 90, 290],
    symex: () => [L.TX - 120, -60, L.LX + 330, 300], side: () => [L.TX - 250, L.GY - 140, L.TX + 360, L.GY + 250],
    find: () => (portrait ? [-250, -330, 250, 330] : [-390, -250, 410, 250]), verify: [-300, -270, 300, 290],
  } as const;
  type Box = readonly [number, number, number, number] | number[];

  // ── World ────────────────────────────────────────────────────────────────
  let glyphs: Glyph[] = [], stars: Star[] = [], nodes: Node[] = [], edges: Edge[] = [];
  let parts: Part[] = [];
  const fx: Record<string, S> = {};
  const F = (k: string) => (fx[k] ??= new S(0, 70, 1));
  const put = (k: string, v: number) => { const f = F(k); f.v = v; f.t = v; f.vel = 0; };
  const comet = { x: new S(0, 160, 0.9), y: new S(0, 160, 0.9), a: new S(0, 60, 1), halo: new S(1, 80, 0.8), rot: new S(0, 50, 0.85), trail: [] as [number, number][], ghost: null as null | { x: number; y: number; a: number; trail: [number, number][] }, lit: [] as S[], free: true, pull: null as null | [number, number] };
  let crack: { pts: [number, number][]; t: number }[] = [];
  const counters = { rank: 0, rank2: 0, typed: 0 };
  let shake = 0;

  function build() {
    V = D.v[vk];
    const code = V.code;
    const lines = code.split("\n");
    const left = -CW * 24.5, top = -LH * (lines.length - 1) / 2;
    const leafOf = new Int32Array(code.length).fill(-1);
    V.ast.forEach((f, i) => { if (f.leaf) for (let b = f.b[0]; b < f.b[1]; b++) leafOf[b] = i; });
    const kindCol = (i: number, ch: string) => {
      const li = leafOf[i]!;
      if (li < 0) return /[A-Za-z]/.test(ch) ? C.kw : /#/.test(ch) ? C.cm : C.pu;
      const k = V.ast[li]!.k;
      if (k.startsWith("string") || k === "escape_sequence") return C.str;
      if (k === "integer" || k === "float") return C.num;
      if (k === "true" || k === "false" || k === "none") return C.kw;
      if (k === "comment") return C.cm;
      return C.fg;
    };
    // glyphs
    glyphs = [];
    let ln = 0, col = 0;
    for (let i = 0; i < code.length; i++) {
      const ch = code[i]!;
      if (ch === "\n") { ln++; col = 0; continue; }
      if (ch !== " ") {
        const hx = left + col * CW, hy = top + ln * LH;
        glyphs.push({ ...ent(hx, hy, 1, 90), ch, hx, hy, leaf: leafOf[i]!, col: kindCol(i, ch), m: new S(0, 60, 1), seed: Math.random() });
      }
      col++;
    }
    // stars: radial tree
    const kids = V.ast.map(() => [] as number[]);
    V.ast.forEach((f, i) => f.p >= 0 && kids[f.p]!.push(i));
    const nLeaves = V.ast.filter((f) => f.leaf).length;
    const maxD = Math.max(...V.ast.map((f) => f.d));
    const ang: number[] = [];
    let li = 0;
    const rec = (i: number) => {
      const k = kids[i]!;
      if (!k.length) { ang[i] = -Math.PI / 2 + (2 * Math.PI * (li + 0.5)) / nLeaves; li++; return; }
      k.forEach(rec);
      ang[i] = (ang[k[0]!]! + ang[k[k.length - 1]!]!) / 2;
    };
    rec(0);
    const inSpan = (b: Span, s: Span) => b[0] >= s[0] && b[1] <= s[1] && b[1] > b[0];
    const posOfByte = (b: number): [number, number] => {
      const before = code.slice(0, b);
      const l = before.split("\n").length - 1;
      return [left + (b - before.lastIndexOf("\n") - 1) * CW, top + l * LH];
    };
    const allN: { fn: Fn; n: CNode }[] = (["thumb", "build_cmd"] as Fn[]).flatMap((fn) => V.cfg[fn].nodes.map((n) => ({ fn, n })));
    stars = V.ast.map((f, i) => {
      const r = f.leaf ? 300 : (f.d * 262) / maxD;
      const rx = f.d === 0 ? 0 : Math.cos(ang[i]!) * r, ry = f.d === 0 ? 0 : Math.sin(ang[i]!) * r;
      const [c0x, c0y] = posOfByte(f.b[0]), [c1x, c1y] = posOfByte(Math.max(f.b[0], f.b[1] - 1));
      const role = inSpan(f.b, V.spans.sink) ? "sink" : inSpan(f.b, V.spans.sanitizer) ? "san" : inSpan(f.b, V.spans.source) || inSpan(f.b, V.spans.route) ? "src" : "";
      // the smallest CFG node whose span holds this star, else its function's entry
      let to: Star["to"] = null, best = 1e9;
      for (const { fn, n } of allN) {
        if (n.span[1] > n.span[0] && f.b[0] >= n.span[0] && f.b[1] <= n.span[1] && n.span[1] - n.span[0] < best) { best = n.span[1] - n.span[0]; to = { fn, id: n.id }; }
      }
      if (!to && inSpan(f.b, V.spans.thumb)) to = { fn: "thumb", id: 0 };
      if (!to && inSpan(f.b, V.spans.build)) to = { fn: "build_cmd", id: 0 };
      const cx = (c0x + c1x) / 2, cy = (c0y + c1y) / 2;
      return { ...ent(cx, cy, 0, 80), f, i, rx, ry, cx, cy, role, pat: inSpan(f.b, V.spans.sink), to };
    });
    // CFG
    nodes = allN.map(({ fn, n }) => {
      const [wx, wy] = nodeXY(fn, n.id);
      const mine = stars.filter((s) => s.to && s.to.fn === fn && s.to.id === n.id);
      const rx = mine.length ? mine.reduce((a, s) => a + s.rx, 0) / mine.length : 0;
      const ry = mine.length ? mine.reduce((a, s) => a + s.ry, 0) / mine.length : 0;
      const role = n.labels.some((l) => l.startsWith("Sink")) ? "sink" : n.labels.some((l) => l.startsWith("Sanitizer")) ? "san" : fn === "thumb" && n.kind === "Entry" ? "src" : "";
      return { ...ent(rx, ry, 0, 100), fn, n, wx, wy, rx, ry, role, sc: new S(1, 90, 0.8) };
    });
    edges = [];
    for (const fn of ["thumb", "build_cmd"] as Fn[]) {
      const seen = new Map<string, Edge>();
      for (const e of V.cfg[fn].edges) {
        const k = `${e.s}-${e.t}`;
        const prev = seen.get(k);
        if (prev) { if (e.k !== "Seq") prev.kind = e.k; continue; }
        const ed: Edge = { fn, s: e.s, t: e.t, kind: e.k, a: new S(0, 70, 1), w: 0 };
        seen.set(k, ed);
        edges.push(ed);
      }
    }
    comet.lit = Array.from({ length: 24 }, () => new S(1, 60, 1));
    comet.a.t = 0; comet.a.snap();
    crack = [];
    parts = [];
  }

  function relayout() {
    portrait = W / H < 0.8;
    L = portrait ? { TX: -70, ARM: 100, BX: 230, LX: 150, LY: -15, GY: -392 } : { TX: -110, ARM: 125, BX: 250, LX: 150, LY: -15, GY: -392 };
    for (const n of nodes) [n.wx, n.wy] = nodeXY(n.fn, n.n.id);
  }

  // ── Camera ───────────────────────────────────────────────────────────────
  const cam = { x: new S(0, 26, 1), y: new S(0, 26, 1), z: new S(1, 26, 1) };
  let camBox: Box | (() => Box) = B.code;
  function curBox(): Box { const b = camBox as Box | (() => Box); return typeof b === "function" ? b() : b; }
  function safe() {
    if (portrait) return beat === 0 ? { x: 14, y: 24, w: W - 28, h: H - 24 - 270 } : { x: 14, y: 150, w: W - 28, h: H - 150 - 80 };
    const left = Math.min(W * 0.3, 420);
    return { x: left, y: 30, w: W - left - 30, h: H - 30 - 76 };
  }
  function fitBox(b: Box, snap = false) {
    const s = safe();
    const bw = b[2]! - b[0]!, bh = b[3]! - b[1]!;
    const z = Math.min(s.w / bw, s.h / bh, portrait ? 1.6 : 1.45);
    // place the box centre at the centre of the safe rect
    cam.z.t = z;
    cam.x.t = (b[0]! + b[2]!) / 2 - (s.x + s.w / 2 - W / 2) / z;
    cam.y.t = (b[1]! + b[3]!) / 2 - (s.y + s.h / 2 - H / 2) / z;
    if (snap) { cam.x.snap(); cam.y.snap(); cam.z.snap(); }
  }
  const sx = (x: number) => (x - cam.x.v) * cam.z.v + W / 2 + shakeX;
  const sy = (y: number) => (y - cam.y.v) * cam.z.v + H / 2 + shakeY;
  let shakeX = 0, shakeY = 0;
  const wx = (px: number) => (px - W / 2) / cam.z.v + cam.x.v;
  const wy = (py: number) => (py - H / 2) / cam.z.v + cam.y.v;
  const px = (n: number, min = 10) => Math.max(min, n * cam.z.v);

  // ── Sprites ──────────────────────────────────────────────────────────────
  const glowCache = new Map<string, HTMLCanvasElement>();
  function glow(col: string): HTMLCanvasElement {
    let c = glowCache.get(col);
    if (c) return c;
    c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, rgba(col, 1));
    gr.addColorStop(0.18, rgba(col, 0.55));
    gr.addColorStop(0.5, rgba(col, 0.12));
    gr.addColorStop(1, rgba(col, 0));
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    glowCache.set(col, c);
    return c;
  }
  const bloom = (x: number, y: number, r: number, col: string, a = 1) => {
    if (a <= 0.01 || r <= 0.5) return;
    ctx.globalAlpha = clamp(a);
    ctx.drawImage(glow(col), x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  };
  // background: nebula + far stars, redrawn on resize
  let bg: HTMLCanvasElement | null = null;
  const far = Array.from({ length: 260 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() ** 3 * 1.4 + 0.3, p: Math.random() * 0.6 + 0.2, t: Math.random() * 6.28 }));
  function paintBg() {
    bg = document.createElement("canvas");
    bg.width = Math.max(1, W * dpr); bg.height = Math.max(1, H * dpr);
    const g = bg.getContext("2d")!;
    g.scale(dpr, dpr);
    g.fillStyle = C.ink;
    g.fillRect(0, 0, W, H);
    const neb = (x: number, y: number, r: number, col: string, a: number) => {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, rgba(col, a)); gr.addColorStop(1, rgba(col, 0));
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
    };
    neb(W * 0.78, H * 0.18, Math.max(W, H) * 0.55, "#3b2a6b", 0.22);
    neb(W * 0.15, H * 0.85, Math.max(W, H) * 0.5, "#5a2416", 0.16);
    neb(W * 0.5, H * 0.5, Math.max(W, H) * 0.35, "#10223a", 0.25);
    const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.55)");
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
  }

  // ── Tweens and scripts ───────────────────────────────────────────────────
  type Tw = { t0: number; dur: number; fn: (t: number) => void; done: () => void; fail: (e: Error) => void; tok: number };
  let tweens: Tw[] = [];
  function tween(ms: number, fn: (t: number) => void = () => {}): Promise<void> {
    const tok = token;
    if (reduce) ms = Math.min(ms, 60);
    return new Promise((done, fail) => tweens.push({ t0: now, dur: Math.max(1, ms), fn, done, fail, tok }));
  }
  const wait = (ms: number) => tween(ms);
  let launchResolve: (() => void) | null = null;

  // ── Beat targets ─────────────────────────────────────────────────────────
  function set(e: Ent, x: number, y: number, a: number, wp = 0, wa = wp) { e.x.t = x; e.y.t = y; e.a.t = a; e.wp = wp; e.wa = wa; }
  function applyBeat(b: number) {
    const lensOn = b >= 7;
    const dim = b >= 14 && b <= 16 ? 0.04 : 1;
    // glyphs: code → stars
    for (const g of glyphs) {
      if (b <= 1) { set(g, g.hx, g.hy, 1, (1 - g.seed) * 0.25); g.m.t = 0; continue; }
      const d = clamp((g.hy + 280) / 560) * 0.9 + g.seed * 0.25;
      g.m.t = 1;
      if (g.leaf >= 0) { const s = stars[g.leaf]!; set(g, s.rx, s.ry, 0, d, d + 0.55); }
      else { set(g, g.hx * 2.6 + (g.seed - 0.5) * 200, g.hy * 2.6, 0, d * 0.6, d * 0.6 + 0.2); }
    }
    const maxD = Math.max(...stars.map((s) => s.f.d));
    for (const s of stars) {
      if (b < 2) { set(s, s.cx, s.cy, 0, 0, 0); continue; }
      if (b <= 4) {
        const d = s.f.leaf ? 0.9 + clamp((s.cy + 280) / 560) * 0.9 : 0.15 + (s.f.d / maxD) * 0.7;
        set(s, s.rx, s.ry, 1, s.f.leaf ? d - 0.35 : d, d);
        continue;
      }
      const dl = 0.05 + ((maxD - s.f.d) / maxD) * 0.6;
      if (s.to) {
        const n = nodes.find((n) => n.fn === s.to!.fn && n.n.id === s.to!.id)!;
        const [tx, ty] = n.fn === "build_cmd" && lensOn ? [L.LX, L.LY] : [n.wx, n.wy];
        set(s, tx, ty, 0, dl, dl + 0.45);
      } else set(s, s.rx * 1.9, s.ry * 1.9, 0, dl, dl);
    }
    nodes.forEach((n, i) => {
      if (b < 5) { set(n, n.rx, n.ry, 0); n.sc.t = 0.6; return; }
      const d = 0.35 + i * 0.03;
      if (n.fn === "build_cmd" && lensOn) { set(n, L.LX, L.LY, 0, i * 0.02, 0); n.sc.t = 0.3; return; }
      set(n, n.wx, n.wy, dim, d, d + 0.15);
      n.sc.t = 1;
    });
    edges.forEach((e, i) => { e.a.t = b < 5 || (e.fn === "build_cmd" && lensOn) ? 0 : dim; e.w = b >= 5 ? 0.5 + i * 0.06 : 0; });

    const on = (k: string, v: boolean | number) => { F(k).t = typeof v === "number" ? v : v ? 1 : 0; };
    on("frame", b <= 1);
    on("pat", b === 3);
    on("roles", b >= 4 && b <= 4);
    on("rolesKeep", b >= 3 && b <= 4);
    on("gate", b >= 5 ? (b >= 14 && b <= 16 ? 0.1 : 1) : 0);
    on("ssa", b === 6);
    on("phi", b === 6);
    on("lens", lensOn ? dim : 0);
    on("order", b === 8);
    on("alias", b === 9);
    on("bounds", b === 11);
    on("symex", b === 12);
    on("side", b === 13);
    on("tainted", b >= 11 && b <= 13 ? 1 : b === 17 ? 1 : 0);
    on("findings", b === 14 ? 1 : b === 15 ? 0.0 : 0);
    on("rank", b === 15);
    on("sphere", b === 16);
    on("lock", 0);
    if (b !== 10) { comet.a.t = 0; comet.ghost = null; }
    if (b < 10) comet.lit.forEach((l) => { l.t = 1; });
    if (b > 10 && b !== 17) { comet.lit.forEach((l, i) => { l.t = i === V.sanBit ? 0 : 1; }); }

    camBox = b <= 1 ? B.code : b <= 4 ? B.radial : b <= 6 ? B.cfg : b === 12 ? B.symex : b === 13 ? B.side : b === 14 || b === 15 ? B.find : b === 16 ? B.verify : B.sum;
  }

  // ── Scripts: one-off moments inside a beat ──────────────────────────────
  const at = (fn: Fn, id: number): [number, number] => {
    const n = nodes.find((n) => n.fn === fn && n.n.id === id)!;
    return [n.wx, n.wy];
  };
  async function flyPath(pts: [number, number][], speed: number, ghostPts?: [number, number][]) {
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1]!, [bx, by] = pts[i]!;
      const g0 = ghostPts?.[i - 1], g1 = ghostPts?.[i];
      const len = Math.hypot(bx - ax, by - ay);
      await tween((len / speed) * 1000, (t) => {
        const e = i === 1 ? ease(t) : t < 1 ? t : 1;
        comet.x.t = lerp(ax, bx, e); comet.y.t = lerp(ay, by, e); comet.x.snap(); comet.y.snap();
        if (comet.ghost && g0 && g1) { comet.ghost.x = lerp(g0[0], g1[0], e); comet.ghost.y = lerp(g0[1], g1[1], e); }
      });
    }
  }
  function burst(x: number, y: number, n: number, col: string, speed = 220, life = 1.1, r = 2.2, g = 0) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.9);
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.5 + Math.random() * 0.7), max: life, r: r * (0.5 + Math.random()), col, drag: 2.2, g });
    }
  }
  function setHint(text: string | null) {
    if (!text) { ui.hint.hidden = true; return; }
    ui.hint.textContent = text;
    ui.hint.hidden = false;
  }

  const scripts: Record<number, () => Promise<void>> = {
    1: async () => { put("scan", 0); F("scan").t = 0; await tween(1700, (t) => { put("scan", ease(t)); }); },
    3: async () => {
      await wait(250);
      await tween(1500, (t) => { put("radar", easeOut(t)); });
      put("radar", 0);
    },
    10: taint,
    14: async () => {
      await wait(200);
      for (const n of nodes) if (n.fn === "thumb") for (let i = 0; i < 6; i++) {
        const [tx, ty] = crystalXY(n.role === "sink" ? 0 : 1);
        const x = n.wx + (Math.random() - 0.5) * 60, y = n.wy;
        parts.push({ x, y, vx: (tx - x) * 1.9, vy: (ty - y) * 1.9, life: 0.55, max: 0.55, r: 2.4, col: C.hot, drag: 0.4, g: 0 });
      }
    },
    15: async () => {
      counters.rank = 0; counters.rank2 = 0; put("rankT", 0);
      await wait(350);
      const [a, b2] = [V.findings[0]?.score ?? 0, V.findings[1]?.score ?? 0];
      await tween(1900, (t) => { const e = easeOut(t); put("rankT", e); counters.rank = Math.round(a * e); counters.rank2 = Math.round(b2 * e); });
    },
    16: verify,
    17: report,
  };

  function crystalXY(i: number): [number, number] {
    if (portrait) return i === 0 ? [0, -150] : [0, 215];
    return i === 0 ? [-170, -20] : [215, -20];
  }

  async function taint() {
    const [gx, gy] = [L.TX, L.GY - 95];
    comet.lit.forEach((l) => { l.t = 1; l.snap(); });
    comet.trail = []; comet.ghost = null; comet.free = true; comet.pull = null;
    comet.x.t = gx; comet.y.t = gy; comet.x.snap(); comet.y.snap();
    comet.a.t = 1; comet.halo.t = 1; comet.rot.t = 0; comet.rot.snap();
    F("lock").t = 0; F("verdict").t = 0; F("verdict").snap();
    F("tainted").t = 0;
    camBox = () => [L.TX - L.ARM - 110, L.GY - 190, L.LX + 90, 290];
    // aim: wait for the player
    root.dataset.phase = "aim";
    setHint(matchMedia("(pointer: coarse)").matches ? "pull the comet back, let go" : "drag the comet back and let go");
    await Promise.race([
      new Promise<void>((r) => { launchResolve = r; }),
      playing ? wait(5200) : new Promise<void>(() => {}),
    ]);
    launchResolve = null;
    setHint(null);
    root.dataset.phase = "fly";
    comet.free = false;
    const start: [number, number] = comet.pull ? [comet.x.v, comet.y.v] : [gx, gy];
    comet.pull = null;
    const E0 = at("thumb", 0), I = at("thumb", 2), T = at("thumb", 3), Fp = at("thumb", 4), C5 = at("thumb", 5), S6 = at("thumb", 6);
    camBox = () => { const x = comet.x.v, y = comet.y.v; return [x - 240, y - 190, x + 240, y + 190]; };
    burst(start[0], start[1], 26, C.hot, 260, 0.8);
    await flyPath([start, [gx, gy + 20], [L.TX, L.GY], E0, I], 520);
    // the branch: both arms can run, so the value goes down both
    comet.ghost = { x: I[0], y: I[1], a: 1, trail: [] };
    await flyPath([I, T, C5], 360, [I, Fp, C5]);
    comet.ghost = null;
    burst(C5[0], C5[1], 18, C.ssa, 140, 0.7);
    // into build_cmd's summary: the escape switches one bit off
    const lens: [number, number] = [L.LX, L.LY];
    await flyPath([C5, lens], 380);
    await wait(700);
    comet.lit[V.sanBit]!.t = 0;
    const ang = (V.sanBit / 24) * Math.PI * 2;
    parts.push({ x: lens[0] + Math.cos(ang) * 26, y: lens[1] + Math.sin(ang) * 26, vx: 40, vy: -60, life: 1.6, max: 1.6, r: 3.4, col: C.san, drag: 0.6, g: 160 });
    burst(lens[0], lens[1], 22, C.san, 160, 0.8);
    F("stripped").t = 1;
    await wait(1200);
    F("stripped").t = 0;
    await flyPath([lens, C5, S6], 420);
    // the sink checks its bit
    camBox = () => [S6[0] - 170, S6[1] - 160, S6[0] + 170, S6[1] + 160];
    F("lock").t = 1;
    comet.halo.t = 4.2;
    await wait(650);
    // turn the ring so the sink's bit sits under the lock's slot (top)
    const target = -Math.PI / 2 - (V.sinkBit / 24) * Math.PI * 2;
    comet.rot.t = target + Math.PI * 2;
    await wait(1300);
    const hit = V.caps.event;
    F("verdict").t = 1;
    if (hit) {
      shake = 16;
      burst(S6[0], S6[1], 120, C.bad, 520, 1.4, 2.8);
      burst(S6[0], S6[1], 60, C.hot, 300, 1.2, 2);
      put("blast", 0); F("blast").t = 0;
      void tween(900, (t) => { put("blast", t); });
    } else {
      burst(S6[0], S6[1], 70, C.san, 160, 1.4, 2);
      comet.a.t = 0;
    }
    await wait(2800);
    comet.halo.t = 1; F("lock").t = 0;
    if (hit) comet.a.t = 0;
    F("tainted").t = 1;
    camBox = B.sum;
    root.dataset.phase = "idle";
  }

  async function verify() {
    put("pay", 0); F("pay").t = 0; put("ben", 0); F("ben").t = 0; F("out").t = 0; F("out").snap(); F("stamp").t = 0; F("stamp").snap();
    crack = [];
    await wait(600);
    await tween(1300, (t) => { put("pay", easeOut(t)); });
    burst(-150, -10, 50, V.verify.triggered ? C.hot : C.san, 240, 0.9);
    F("out").t = 1;
    if (V.verify.triggered) {
      shake = 8;
      for (let i = 0; i < 9; i++) {
        const a0 = Math.random() * Math.PI * 2;
        const pts: [number, number][] = [[-150, -10]];
        let x = -150, y = -10, a = a0;
        for (let j = 0; j < 7; j++) { a += (Math.random() - 0.5) * 0.9; x += Math.cos(a) * 34; y += Math.sin(a) * 34; if (Math.hypot(x, y + 10) > 222) break; pts.push([x, y]); }
        crack.push({ pts, t: 0 });
      }
      void tween(700, (t) => { crack.forEach((c) => (c.t = t)); });
    }
    await wait(900);
    if (V.verify.differential) {
      await tween(1100, (t) => { put("ben", easeOut(t)); });
      F("out2").t = 1;
      await wait(500);
    }
    F("stamp").t = 1;
    await wait(900);
  }

  async function report() {
    const text = V.console.trimEnd();
    ui.console.hidden = false;
    ui.console.innerHTML = "";
    const pre = ui.console;
    const n = text.length;
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const paint = (k: number) => {
      const shown = esc(text.slice(0, k)).replace(/✖ \[HIGH\]/g, '<span class="x">✖ [HIGH]</span>').replace(/✖ \[MEDIUM\]/g, '<span class="x">✖ [MEDIUM]</span>');
      pre.innerHTML = shown + (k < n ? '<span class="caret"></span>' : "");
    };
    await tween(Math.min(2600, n * 6), (t) => paint(Math.floor(n * t)));
    paint(n);
    await wait(2200);
    ui.console.hidden = true;
    showFix(true);
  }

  // ── Beats ────────────────────────────────────────────────────────────────
  let nameTimer = 0;
  function hud(b: number) {
    const bt = D.beats[b]!;
    root.dataset.beat = String(b);
    ui.n.textContent = String(b).padStart(2, "0");
    ui.act.textContent = bt.act;
    ui.name.classList.add("out");
    clearTimeout(nameTimer);
    nameTimer = window.setTimeout(() => { ui.name.textContent = bt.name; ui.name.classList.remove("out"); }, 140);
    ui.stat.textContent = V.stats[b] ?? "";
    if (bt.href) { ui.src.hidden = false; ui.src.href = bt.href; ui.src.textContent = bt.src; } else ui.src.hidden = true;
    ui.ticks.forEach((t, i) => { t.classList.toggle("on", i + 1 === b); t.classList.toggle("done", i + 1 < b); t.setAttribute("aria-current", i + 1 === b ? "step" : "false"); });
  }
  const DWELL: Record<number, number> = { 1: 300, 2: 3400, 3: 900, 4: 2800, 5: 3200, 6: 3200, 7: 3000, 8: 2200, 9: 2600, 10: 900, 11: 2600, 12: 3200, 13: 2600, 14: 2600, 15: 1500, 16: 1400 };
  async function go(b: number) {
    b = Math.max(0, Math.min(N - 1, b));
    const tok = ++token;
    for (const t of tweens) t.fail(new Cancelled());
    tweens = [];
    if (launchResolve) launchResolve = null;
    setHint(null);
    root.dataset.phase = "idle";
    ui.console.hidden = true;
    showFix(false);
    beat = b;
    ui.intro.classList.toggle("gone", b > 0);
    hud(b);
    applyBeat(b);
    for (const k of ["scan", "radar", "blast", "pay", "ben"]) put(k, 0);
    if (b !== 16) { for (const k of ["out", "out2", "stamp"]) F(k).t = 0; crack = []; }
    if (b !== 15) F("rankT").t = 0;
    if (history.replaceState) history.replaceState(null, "", (vk === "fixed" ? "?fixed" : location.pathname) + (b ? `#${D.beats[b]!.id}` : ""));
    try {
      await scripts[b]?.();
      if (tok !== token) return;
      if (playing && b < N - 1) {
        await wait(DWELL[b] ?? 2400);
        if (tok === token) void go(b + 1);
      } else if (b === N - 1) setPlaying(false);
    } catch (e) {
      if (!(e instanceof Cancelled)) throw e;
    }
  }
  function setPlaying(p: boolean) {
    playing = p;
    root.toggleAttribute("data-playing", p);
    ui.play.setAttribute("aria-label", p ? "Pause" : "Play");
  }

  // ── The fix: your move ───────────────────────────────────────────────────
  function showFix(on: boolean) {
    ui.fix.hidden = !on;
    if (on) {
      camBox = () => [L.TX - L.ARM - 110, -420, L.LX + 90, portrait ? 520 : 440];
      F("tainted").t = 1;
      F("lensHi").t = 1;
      ui.lenses.forEach((l) => { const me = l.dataset.lens === vk; l.classList.toggle("now", me); l.setAttribute("aria-pressed", String(me)); });
      const q = ui.fix.querySelector(".fix-q");
      if (q) q.innerHTML = vk === "vuln" ? "Your move. Drop the right escape into <code>build_cmd</code>." : "Fixed. The shell bit is off before the sink. Break it again?";
    } else F("lensHi").t = 0;
  }
  function choose(k: Key) {
    if (k === vk) return;
    vk = k;
    build();
    relayout();
    applyBeat(10);
    for (const e of [...glyphs, ...stars, ...nodes]) { e.x.snap(); e.y.snap(); e.a.snap(); e.wp = 0; e.wa = 0; }
    for (const n of nodes) n.sc.snap();
    for (const e of edges) { e.a.snap(); e.w = 0; }
    burst(L.LX, L.LY, 60, k === "fixed" ? C.san : C.hot, 260, 1);
    root.dataset.variant = k;
    setPlaying(true);
    void go(10);
  }
  // drag a lens chip onto build_cmd, or just press it
  for (const chip of ui.lenses) {
    let ghost: HTMLElement | null = null, moved = false, sx0 = 0, sy0 = 0;
    chip.addEventListener("pointerdown", (e) => {
      if (chip.dataset.lens === vk) return;
      sx0 = e.clientX; sy0 = e.clientY; moved = false;
      chip.setPointerCapture(e.pointerId);
    });
    chip.addEventListener("pointermove", (e) => {
      if (!chip.hasPointerCapture(e.pointerId)) return;
      if (!moved && Math.hypot(e.clientX - sx0, e.clientY - sy0) < 6) return;
      if (!ghost) { ghost = chip.cloneNode(true) as HTMLElement; ghost.classList.add("drag"); document.body.appendChild(ghost); chip.style.opacity = ".25"; }
      moved = true;
      ghost.style.left = e.clientX + "px"; ghost.style.top = e.clientY + "px";
      const r = canvas.getBoundingClientRect();
      F("lensHi").t = Math.hypot(e.clientX - r.left - sx(L.LX), e.clientY - r.top - sy(L.LY)) < 110 ? 2 : 1;
    });
    const end = (e: PointerEvent) => {
      if (!chip.hasPointerCapture(e.pointerId)) return;
      chip.releasePointerCapture(e.pointerId);
      chip.style.opacity = "";
      ghost?.remove(); ghost = null;
      if (!moved) return;
      const r = canvas.getBoundingClientRect();
      if (Math.hypot(e.clientX - r.left - sx(L.LX), e.clientY - r.top - sy(L.LY)) < 110) choose(chip.dataset.lens as Key);
      else F("lensHi").t = 1;
    };
    chip.addEventListener("pointerup", end);
    chip.addEventListener("pointercancel", end);
    chip.addEventListener("click", () => { if (!moved) choose(chip.dataset.lens as Key); });
  }

  // ── Slingshot ────────────────────────────────────────────────────────────
  let pulling = false;
  canvas.addEventListener("pointerdown", (e) => {
    if (root.dataset.phase !== "aim") return;
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (Math.hypot(x - sx(comet.x.v), y - sy(comet.y.v)) < 90) {
      pulling = true;
      root.dataset.phase = "pull";
      canvas.setPointerCapture(e.pointerId);
      e.preventDefault();
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) / Math.max(1, W) - 0.5; mouse.y = (e.clientY - r.top) / Math.max(1, H) - 0.5;
    if (!pulling) return;
    let dx = wx(e.clientX - r.left) - L.TX, dy = wy(e.clientY - r.top) - (L.GY - 95);
    const d = Math.hypot(dx, dy), max = 120;
    if (d > max) { dx *= max / d; dy *= max / d; }
    comet.pull = [dx, dy];
    comet.x.t = L.TX + dx; comet.y.t = L.GY - 95 + dy;
  });
  const release = (e: PointerEvent) => {
    if (!pulling) {
      // a tap anywhere also fires
      if (root.dataset.phase === "aim" && e.type === "pointerup") launchResolve?.();
      return;
    }
    pulling = false;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    root.dataset.phase = "aim";
    launchResolve?.();
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  const mouse = { x: 0, y: 0 };

  // ── Controls ─────────────────────────────────────────────────────────────
  ui.go.addEventListener("click", () => { setPlaying(true); void go(1); });
  ui.play.addEventListener("click", () => {
    if (playing) { setPlaying(false); return; }
    setPlaying(true);
    if (root.dataset.phase === "aim") launchResolve?.();
    else void go(beat >= N - 1 ? 1 : beat + 1);
  });
  ui.restart.addEventListener("click", () => { if (vk !== "vuln") { vk = "vuln"; build(); relayout(); root.dataset.variant = "vuln"; } setPlaying(false); void go(0); });
  ui.ticks.forEach((t) => t.addEventListener("click", () => { setPlaying(false); void go(Number(t.dataset.tick)); }));
  document.addEventListener("keydown", (e) => {
    const tg = e.target as HTMLElement;
    if (!visible || e.metaKey || e.ctrlKey || e.altKey || tg.closest("input,textarea,select,[contenteditable]")) return;
    if (!root.contains(tg) && tg !== document.body) return;
    if (beat === 0 && (e.key === "ArrowRight" || e.key === " ")) { e.preventDefault(); setPlaying(true); void go(1); return; }
    if (e.key === "ArrowRight" || (e.key === " " && (e.target as HTMLElement).tagName !== "BUTTON")) {
      e.preventDefault();
      if (root.dataset.phase === "aim") launchResolve?.();
      else { setPlaying(false); void go(beat + 1); }
    } else if (e.key === "ArrowLeft") { e.preventDefault(); setPlaying(false); void go(beat - 1); }
  });
  stage.tabIndex = -1;
  stage.addEventListener("pointerdown", () => { if (document.activeElement === document.body) stage.focus({ preventScroll: true }); });

  // ── Drawing ──────────────────────────────────────────────────────────────
  function text(s: string, x: number, y: number, size: number, col: string, align: CanvasTextAlign = "center", font = MONO, weight = "") {
    ctx.font = `${weight}${weight ? " " : ""}${size}px ${font}`;
    ctx.textBaseline = "middle";
    ctx.fillStyle = col;
    // keep labels on screen: slide them in from the edge rather than cut them
    const w = ctx.measureText(s).width, m = 10;
    let x0 = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
    const tf = ctx.getTransform();
    if (tf.b === 0 && tf.c === 0 && tf.e === 0 && tf.f === 0) {
      if (x0 + w > W - m) x0 = W - m - w;
      if (x0 < m) x0 = m;
    }
    ctx.textAlign = "left";
    ctx.fillText(s, x0, y);
  }
  function pill(x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, r);
  }
  const nodeAt = (fn: Fn, id: number) => nodes.find((n) => n.fn === fn && n.n.id === id);
  const nodeBox = (n: Node) => {
    const fs = px(14.5, 10.5);
    const label = F("ssa").v > 0.5 ? n.n.ssa : n.n.code;
    ctx.font = `${fs}px ${MONO}`;
    const w = ctx.measureText(label).width + fs * 2.2;
    return { w: w * n.sc.v, h: fs * 2.5 * n.sc.v, fs, label };
  };

  function drawFar(t: number) {
    const ox = -cam.x.v * 0.04 * cam.z.v + mouse.x * -14, oy = -cam.y.v * 0.04 * cam.z.v + mouse.y * -14;
    for (const s of far) {
      const x = ((s.x * W + ox * s.p) % W + W) % W, y = ((s.y * H + oy * s.p) % H + H) % H;
      ctx.globalAlpha = 0.35 + 0.35 * Math.sin(t * 0.0012 * (1 + s.p) + s.t);
      ctx.fillStyle = "#d8d2ff";
      ctx.fillRect(x, y, s.r, s.r);
    }
    ctx.globalAlpha = 1;
  }

  function drawCode() {
    const fr = F("frame").v;
    const z = cam.z.v;
    if (fr > 0.01) {
      const x0 = sx(-CW * 26.5), y0 = sy(-LH * 11.2), x1 = sx(CW * 26), y1 = sy(LH * 10.6);
      ctx.strokeStyle = rgba(C.fg, 0.1 * fr);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(x0, y0, x1 - x0, y1 - y0, 14 * z); ctx.stroke();
      text("app.py", x0 + 16 * z, y0 - 14 * z, px(12, 10), rgba(C.dim, fr), "left");
      const sc = F("scan").v;
      if (sc > 0 && sc < 1) {
        const yy = lerp(y0, y1, sc);
        const gr = ctx.createLinearGradient(0, yy - 60 * z, 0, yy);
        gr.addColorStop(0, rgba(C.hot, 0)); gr.addColorStop(1, rgba(C.hot, 0.18 * fr));
        ctx.fillStyle = gr; ctx.fillRect(x0, yy - 60 * z, x1 - x0, 60 * z);
        ctx.fillStyle = rgba(C.hot, 0.8 * fr); ctx.fillRect(x0, yy, x1 - x0, 1.5);
      }
    }
    const fs = FS * z;
    ctx.font = `${fs}px ${MONO}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.globalCompositeOperation = "source-over";
    for (const g of glyphs) {
      const a = g.a.v;
      if (a < 0.01) continue;
      const x = sx(g.x.v), y = sy(g.y.v), m = clamp(g.m.v);
      if (m < 0.98) { ctx.globalAlpha = a * (1 - m); ctx.fillStyle = g.col; ctx.fillText(g.ch, x, y); }
      if (m > 0.02) { ctx.globalAlpha = 1; bloom(x + 3 * z, y, 7 * z + 2, g.col === C.pu || g.col === C.kw ? "#9a8fd8" : C.fg, a * m * 0.9); }
    }
    ctx.globalAlpha = 1;
  }

  function drawStars(t: number) {
    const roles = F("roles").v, rk = F("rolesKeep").v, pat = F("pat").v, radar = F("radar").v;
    ctx.lineWidth = 1;
    for (const s of stars) {
      if (s.f.p < 0) continue;
      const p = stars[s.f.p]!;
      const a = Math.min(s.a.v, p.a.v);
      if (a < 0.01) continue;
      ctx.strokeStyle = rgba(s.pat && pat > 0.01 ? C.sink : "#a9a2ff", 0.22 * a + (s.pat ? 0.4 * pat * a : 0));
      ctx.beginPath(); ctx.moveTo(sx(p.x.v), sy(p.y.v)); ctx.lineTo(sx(s.x.v), sy(s.y.v)); ctx.stroke();
    }
    const R = Math.hypot(W, H) * 0.6;
    if (radar > 0.001 && radar < 1) {
      ctx.strokeStyle = rgba(C.sink, 0.5 * (1 - radar));
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx(0), sy(0), radar * 340 * cam.z.v, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalCompositeOperation = "lighter";
    for (const s of stars) {
      const a = s.a.v;
      if (a < 0.01) continue;
      const x = sx(s.x.v), y = sy(s.y.v);
      const tw = 0.8 + 0.2 * Math.sin(t * 0.003 + s.i);
      let col = s.f.leaf ? C.fg : "#b9b0ff";
      let r = (s.f.leaf ? 9 : 6 + (10 - Math.min(10, s.f.d)) * 0.5) * cam.z.v + 2;
      const swept = radar > 0 && Math.hypot(s.rx, s.ry) < radar * 340;
      if (s.pat && (pat > 0.5 || swept)) { col = C.sink; r *= 1.5; }
      if (s.role && Math.max(roles, rk * 0) > 0.01) { col = s.role === "src" ? C.src : s.role === "san" ? C.san : C.sink; r *= 1 + roles * 0.6; }
      bloom(x, y, r * 2.2, col, a * tw);
      bloom(x, y, r * 0.7, "#ffffff", a * 0.8);
    }
    ctx.globalCompositeOperation = "source-over";
    void R;
    // tags
    if (pat > 0.01) {
      const sink = stars.filter((s) => s.pat).sort((a, b) => a.f.d - b.f.d)[0];
      if (sink) text(V.findings.find((f) => f.rule.startsWith("py."))?.rule ?? "", sx(sink.x.v), sy(sink.y.v) - px(30, 18), px(13, 10.5), rgba(C.sink, pat), "center");
    }
    if (roles > 0.01) {
      for (const role of ["src", "san", "sink"] as const) {
        const s = stars.filter((x) => x.role === role).sort((a, b) => a.f.d - b.f.d)[0];
        if (!s) continue;
        const col = role === "src" ? C.src : role === "san" ? C.san : C.sink;
        const label = role === "src" ? "source" : role === "san" ? "sanitizer" : "sink";
        const x = sx(s.x.v), y = sy(s.y.v);
        const out = Math.atan2(s.y.v, s.x.v);
        const lx = x + Math.cos(out) * px(46, 30), ly = y + Math.sin(out) * px(46, 30);
        ctx.strokeStyle = rgba(col, 0.6 * roles); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(lx, ly); ctx.stroke();
        text(label, lx + (Math.cos(out) > 0 ? 6 : -6), ly, px(14, 11), rgba(col, roles), Math.cos(out) > 0 ? "left" : "right", SANS, "600");
      }
    }
  }

  function edgePts(e: Edge) {
    const A = nodeAt(e.fn, e.s), Bn = nodeAt(e.fn, e.t);
    if (!A || !Bn) return null;
    const a = nodeBox(A), b = nodeBox(Bn);
    return { x0: sx(A.x.v), y0: sy(A.y.v) + a.h / 2, x1: sx(Bn.x.v), y1: sy(Bn.y.v) - b.h / 2 - 3 };
  }
  const onPath = (e: Edge) => e.fn === "thumb";
  function drawCfg(t: number) {
    const tainted = F("tainted").v;
    const bad = V.caps.event;
    for (const e of edges) {
      const a = e.a.v * (1 - 0.82 * clamp(F("lock").v));
      if (a < 0.01) continue;
      const p = edgePts(e);
      if (!p) continue;
      const { x0, y0, x1, y1 } = p;
      const path = () => {
        ctx.beginPath(); ctx.moveTo(x0, y0);
        if (Math.abs(x0 - x1) < 1) ctx.lineTo(x1, y1);
        else { const m = (y1 - y0) * 0.5; ctx.bezierCurveTo(x0, y0 + m, x1, y1 - m, x1, y1); }
      };
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = rgba(e.kind === "True" ? C.san : e.kind === "False" ? "#e49a86" : C.fg, 0.32 * a);
      path(); ctx.stroke();
      if (tainted > 0.01 && onPath(e) && !(e.s === 6 && !bad) && e.s !== 7 && !(e.s === 6)) {
        ctx.save();
        ctx.setLineDash([6, 10]); ctx.lineDashOffset = -t * 0.04;
        ctx.strokeStyle = rgba(C.hot, 0.85 * tainted * a); ctx.lineWidth = 2;
        path(); ctx.stroke();
        ctx.restore();
      }
      // arrowhead
      ctx.fillStyle = rgba(C.fg, 0.45 * a);
      ctx.beginPath(); ctx.moveTo(x1, y1 + 3); ctx.lineTo(x1 - 4, y1 - 4); ctx.lineTo(x1 + 4, y1 - 4); ctx.fill();
      if (e.kind === "True" || e.kind === "False") {
        const mx = (x0 + x1) / 2 + (x1 < x0 ? -14 : 14), my = (y0 + y1) / 2;
        text(e.kind === "True" ? "T" : "F", mx, my, px(12, 10), rgba(e.kind === "True" ? C.san : "#e49a86", a), "center");
        const bd = F("bounds").v;
        if (bd > 0.01) {
          ctx.strokeStyle = rgba(C.san, bd); ctx.lineWidth = 1.5;
          const cx = lerp(x0, x1, 0.86), cy = lerp(y0, y1, 0.62), r = px(9, 7);
          ctx.fillStyle = rgba("#0d1612", bd); ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(cx - r * 0.45, cy); ctx.lineTo(cx - r * 0.1, cy + r * 0.38); ctx.lineTo(cx + r * 0.5, cy - r * 0.35); ctx.stroke();
        }
      }
    }
    // gate: the route
    const ga = F("gate").v;
    if (ga > 0.01) {
      const E0 = nodeAt("thumb", 0);
      const gx = sx(L.TX), gy = sy(L.GY), fs = px(14, 10.5);
      const label = "GET /thumb/<name>";
      ctx.font = `${fs}px ${MONO}`;
      const w = ctx.measureText(label).width + fs * 2.4, h = fs * 2.4;
      ctx.fillStyle = rgba("#0d1826", 0.95 * ga); ctx.strokeStyle = rgba(C.src, 0.8 * ga); ctx.lineWidth = 1.3;
      pill(gx, gy, w, h, h / 2); ctx.fill(); ctx.stroke();
      text(label, gx, gy, fs, rgba(C.src, ga));
      if (E0) {
        ctx.setLineDash([3, 4]); ctx.strokeStyle = rgba(C.src, 0.5 * ga);
        ctx.beginPath(); ctx.moveTo(gx, gy + h / 2); ctx.lineTo(sx(E0.x.v), sy(E0.y.v) - nodeBox(E0).h / 2); ctx.stroke(); ctx.setLineDash([]);
      }
      const sd = F("side").v;
      if (sd > 0.01) {
        // an open padlock: nothing stands in front of this route
        const lx = gx + w / 2 + px(26, 18), ly = gy, s = px(12, 9);
        ctx.strokeStyle = rgba(C.sink, sd); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(lx, ly - s * 0.9, s * 0.7, Math.PI, Math.PI * 1.9); ctx.stroke();
        ctx.fillStyle = rgba(C.sink, sd); ctx.fillRect(lx - s * 0.9, ly - s * 0.4, s * 1.8, s * 1.4);
        text("public · no auth check", lx + s * 1.6, ly, px(13, 10.5), rgba(C.sink, sd), "left", SANS, "600");
        bloom(gx, gy, w * 0.8, C.sink, 0.25 * sd);
      }
    }
    // nodes
    const lockDim = 1 - 0.82 * clamp(F("lock").v);
    for (const n of nodes) {
      const a = n.a.v * (n.role === "sink" ? 1 : lockDim);
      if (a < 0.01) continue;
      const x = sx(n.x.v), y = sy(n.y.v);
      const { w, h, fs, label } = nodeBox(n);
      let stroke = rgba(C.fg, 0.22 * a), fill = rgba("#121118", 0.94 * a), tc = rgba(C.fg, a);
      if (n.role === "sink") { stroke = rgba(C.sink, 0.9 * a); tc = rgba(C.sink, a); }
      if (n.role === "san") { stroke = rgba(C.san, 0.9 * a); tc = rgba(C.san, a); }
      if (n.role === "sink" && tainted > 0.01) {
        if (bad) { stroke = mix(C.sink, C.bad, tainted, a); fill = mix("#121118", "#3a0d08", tainted, 0.95 * a); tc = mix(C.sink, "#ffd7cf", tainted, a); bloom(x, y, w * 0.9, C.bad, 0.45 * tainted * a * (0.8 + 0.2 * Math.sin(t * 0.006))); }
        else { stroke = mix(C.sink, C.san, tainted, a); bloom(x, y, w * 0.7, C.san, 0.25 * tainted * a); }
      }
      ctx.fillStyle = fill; ctx.strokeStyle = stroke; ctx.lineWidth = 1.2;
      const pillish = n.n.kind === "Entry" || n.n.kind === "Exit";
      pill(x, y, w, h, pillish ? h / 2 : 7 * Math.min(1, cam.z.v)); ctx.fill(); ctx.stroke();
      if (n.sc.v > 0.7) text(label, x, y + 0.5, fs, n.n.kind === "Exit" ? rgba(C.dim, a) : tc);
      if (F("ssa").v > 0.01 && n.fn === "thumb" && n.n.kind !== "Exit") {
        text(`L${n.n.line}`, x - w / 2 - 8, y, px(11, 9), rgba(C.dim, a * F("ssa").v), "right");
      }
    }
    // φ where the arms meet
    const phi = F("phi").v;
    if (phi > 0.01) {
      const n5 = nodeAt("thumb", 5);
      if (n5) {
        const x = sx(n5.x.v), y = sy(n5.y.v) - nodeBox(n5).h / 2 - px(26, 18);
        bloom(x, y, px(40, 26), C.ssa, 0.5 * phi);
        text("φ", x, y, px(24, 16), rgba(C.ssa, phi), "center", SANS, "700");
        text(V.phi, x + px(22, 14), y, px(13, 10.5), rgba(C.ssa, phi), "left");
      }
    }
  }

  function drawLens(t: number) {
    const a = F("lens").v * (1 - 0.82 * clamp(F("lock").v));
    if (a < 0.01) return;
    const hi = F("lensHi").v;
    const x = sx(L.LX), y = sy(L.LY), rx = px(62, 44), ry = px(40, 28);
    bloom(x, y, rx * (1.6 + hi * 0.5), C.san, (0.25 + hi * 0.2 * (0.7 + 0.3 * Math.sin(t * 0.006))) * a);
    const gr = ctx.createLinearGradient(x - rx, y - ry, x + rx, y + ry);
    gr.addColorStop(0, rgba("#d9fff0", 0.16 * a)); gr.addColorStop(0.5, rgba(C.san, 0.06 * a)); gr.addColorStop(1, rgba("#0b2a1e", 0.3 * a));
    ctx.fillStyle = gr; ctx.strokeStyle = rgba(C.san, 0.85 * a); ctx.lineWidth = 1.5 + hi;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = rgba("#ffffff", 0.35 * a); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(x - rx * 0.2, y - ry * 0.25, rx * 0.6, ry * 0.45, -0.2, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke();
    text("build_cmd", x, y - px(6, 4), px(14, 10.5), rgba(C.fg, a), "center", MONO, "600");
    text(V.san, x, y + px(11, 8), px(12, 9.5), rgba(C.san, a));
    text(V.summary, x, y + ry + px(16, 12), px(12, 9.5), rgba(C.san, 0.8 * a));
    // link to the call site
    const n5 = nodeAt("thumb", 5);
    if (n5 && n5.a.v > 0.05) {
      ctx.setLineDash([3, 5]); ctx.strokeStyle = rgba(C.san, 0.45 * a); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(sx(n5.x.v) + nodeBox(n5).w / 2, sy(n5.y.v)); ctx.lineTo(x - rx, y); ctx.stroke(); ctx.setLineDash([]);
    }
    const st = F("stripped").v;
    if (st > 0.01) text(`− ${D.capShort[V.sanBit]}`, x + rx + px(10, 8), y - ry, px(16, 12), rgba(C.san, st), "left", MONO, "700");
    // call order
    const o = F("order").v;
    if (o > 0.01) {
      const badge = (bx: number, by: number, n: string) => {
        const r = px(15, 11);
        ctx.fillStyle = rgba(C.hot, o); ctx.beginPath(); ctx.arc(bx, by, r, 0, 7); ctx.fill();
        text(n, bx, by + 0.5, r * 1.1, rgba("#1a0904", o), "center", SANS, "800");
      };
      badge(x - rx - px(6, 4), y - ry, "1");
      const e0 = nodeAt("thumb", 0);
      if (e0) badge(sx(e0.x.v) - nodeBox(e0).w / 2 - px(8, 6), sy(e0.y.v) - nodeBox(e0).h / 2, "2");
    }
  }

  function drawAlias() {
    const a = F("alias").v;
    if (a < 0.01) return;
    V.alias.forEach((al, i) => {
      const n = nodeAt("thumb", al.node);
      if (!n) return;
      const b = nodeBox(n);
      const x = sx(n.x.v) - b.w / 2, y = sy(n.y.v);
      const tx = x - px(70, 40) - (n.n.id === 0 ? 0 : px(10 * i, 6 * i)), ty = y;
      ctx.strokeStyle = rgba(C.ssa, 0.7 * a); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.fillStyle = rgba(C.ssa, a); ctx.beginPath(); ctx.arc(tx, ty, 3, 0, 7); ctx.fill();
      text(al.loc, tx - 8, ty - px(8, 6), px(13, 10.5), rgba(C.ssa, a), "right");
      text(al.vals.join(" "), tx - 8, ty + px(9, 7), px(11.5, 9.5), rgba(C.ssa, 0.7 * a), "right");
    });
  }

  function drawBoundsTypes() {
    const a = F("bounds").v;
    if (a < 0.01) return;
    const n7 = nodeAt("thumb", 7);
    if (!n7) return;
    const b = nodeBox(n7);
    V.typed.forEach((s, i) => text(s, sx(n7.x.v) + b.w / 2 + px(14, 10), sy(n7.y.v) + i * 14, px(13, 10.5), rgba(C.san, a), "left"));
  }

  function drawSymex() {
    const a = F("symex").v;
    if (a < 0.01) return;
    const S6 = nodeAt("thumb", 6);
    if (!S6) return;
    const s6x = sx(S6.x.v) + nodeBox(S6).w / 2, s6y = sy(S6.y.v);
    if (!V.symex) {
      text("nothing to solve", s6x + px(24, 16), s6y, px(14, 11), rgba(C.san, a), "left", SANS, "600");
      return;
    }
    const tree = V.symex.tree;
    const rx = L.TX + 360, ry = 110;
    const box = (wx0: number, wy0: number, s: string, col: string, al: number) => {
      const x = sx(wx0), y = sy(wy0), fs = px(13, 10);
      ctx.font = `${fs}px ${MONO}`;
      const w = ctx.measureText(s).width + fs * 1.6, h = fs * 2.1;
      ctx.fillStyle = rgba("#121118", 0.95 * al); ctx.strokeStyle = rgba(col, 0.9 * al); ctx.lineWidth = 1.2;
      pill(x, y, w, h, 6); ctx.fill(); ctx.stroke();
      text(s, x, y + 0.5, fs, rgba(col, al));
      return [x, y, h] as const;
    };
    const line = (x0: number, y0: number, x1: number, y1: number, col: string, al: number) => {
      ctx.strokeStyle = rgba(col, 0.55 * al); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    };
    ctx.setLineDash([3, 4]); line(s6x, s6y, sx(rx) - px(70, 50), sy(ry), C.sink, a); ctx.setLineDash([]);
    const kids = tree.c;
    const xs = kids.map((_, i) => rx + (i - (kids.length - 1) / 2) * 120);
    kids.forEach((c, i) => {
      const al = clamp(a * 3 - 0.5 - i * 0.3);
      line(sx(rx), sy(ry) + 10, sx(xs[i]!), sy(ry + 80) - 10, C.fg, al);
      c.c.forEach((g) => {
        const al2 = clamp(a * 3 - 1.4);
        line(sx(xs[i]!), sy(ry + 80) + 10, sx(xs[i]!), sy(ry + 150) - 10, C.hot, al2);
        box(xs[i]!, ry + 150, g.t, C.hot, al2);
        bloom(sx(xs[i]!), sy(ry + 150), px(50, 30), C.hot, 0.35 * al2);
      });
      box(xs[i]!, ry + 80, c.t, c.c.length ? C.san : C.dim, al);
    });
    box(rx, ry, tree.t, C.sink, a);
    text(`${V.symex.verdict} · ${V.symex.paths} paths`, sx(rx), sy(ry + 205), px(14, 11), rgba(V.symex.verdict === "confirmed" ? C.bad : C.san, a), "center", SANS, "700");
  }

  function drawComet(t: number) {
    const a = comet.a.v;
    // the sink's lock, around the sink node
    const lk = F("lock").v;
    const S6 = nodeAt("thumb", 6);
    if (lk > 0.01 && S6) {
      const x = sx(S6.x.v), y = sy(S6.y.v), R = px(132, 96);
      ctx.strokeStyle = rgba(C.sink, 0.5 * lk); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, R, -Math.PI / 2 + 0.12, Math.PI * 1.5 - 0.12); ctx.stroke();
      // the one slot the sink cares about
      const sl = rgba(C.sink, lk);
      ctx.fillStyle = sl;
      ctx.beginPath(); ctx.moveTo(x - 7, y - R - 12); ctx.lineTo(x + 7, y - R - 12); ctx.lineTo(x, y - R + 2); ctx.fill();
      text(`sink needs ${D.capShort[V.sinkBit]}`, x, y - R - px(26, 20), px(13, 10.5), sl, "center", MONO, "700");
      const vd = F("verdict").v;
      if (vd > 0.01) {
        const ok = V.caps.event;
        text(ok ? "taint event" : "no event", x, y + R + px(24, 18), px(22, 15), rgba(ok ? C.bad : C.san, vd), "center", SANS, "800");
        text(`${V.caps.after} & ${V.caps.sink} = ${V.caps.and}`, x, y + R + px(48, 34), px(12.5, 10), rgba(C.fg, 0.8 * vd));
      }
      const bl = F("blast").v;
      if (bl > 0 && bl < 1) {
        ctx.strokeStyle = rgba(C.bad, 1 - bl); ctx.lineWidth = 3 * (1 - bl) + 1;
        ctx.beginPath(); ctx.arc(x, y, R * (0.3 + bl * 2.4), 0, 7); ctx.stroke();
        ctx.strokeStyle = rgba(C.hot, 0.6 * (1 - bl));
        ctx.beginPath(); ctx.arc(x, y, R * (0.2 + bl * 1.6), 0, 7); ctx.stroke();
      }
    }
    if (a < 0.01) return;
    const x = sx(comet.x.v), y = sy(comet.y.v), z = cam.z.v;
    // trail
    comet.trail.push([comet.x.v, comet.y.v]);
    if (comet.trail.length > 34) comet.trail.shift();
    ctx.globalCompositeOperation = "lighter";
    const drawTrail = (tr: [number, number][], al: number) => {
      for (let i = 1; i < tr.length; i++) {
        const k = i / tr.length;
        ctx.strokeStyle = rgba(C.hot, k * 0.55 * al);
        ctx.lineWidth = k * 9 * z + 0.5;
        ctx.beginPath(); ctx.moveTo(sx(tr[i - 1]![0]), sy(tr[i - 1]![1])); ctx.lineTo(sx(tr[i]![0]), sy(tr[i]![1])); ctx.stroke();
      }
    };
    drawTrail(comet.trail, a);
    if (comet.ghost) {
      comet.ghost.trail.push([comet.ghost.x, comet.ghost.y]);
      if (comet.ghost.trail.length > 30) comet.ghost.trail.shift();
      drawTrail(comet.ghost.trail, 0.7);
      bloom(sx(comet.ghost.x), sy(comet.ghost.y), 30 * z + 8, C.hot, 0.7);
      bloom(sx(comet.ghost.x), sy(comet.ghost.y), 7 * z + 3, "#ffffff", 0.9);
    }
    bloom(x, y, (46 + 6 * Math.sin(t * 0.01)) * z + 10, C.hot, a);
    bloom(x, y, 12 * z + 4, "#fff6ec", a);
    // halo: the 24 capability bits riding the value
    const hr = comet.halo.v;
    const R = (24 + (hr - 1) * 22) * z + 6;
    const rot = comet.rot.v + (comet.free ? t * 0.0006 : 0);
    const big = clamp((hr - 1.6) / 2);
    for (let i = 0; i < 24; i++) {
      const lit = clamp(comet.lit[i]!.v);
      const an = rot + (i / 24) * Math.PI * 2;
      const bx = x + Math.cos(an) * R, by = y + Math.sin(an) * R;
      const key = i === V.sinkBit;
      const col = key ? "#fff1a8" : C.hot;
      if (lit > 0.02) bloom(bx, by, (key ? 11 : 7) * z * (1 + big * 0.8) + 3, col, a * lit);
      ctx.fillStyle = lit > 0.5 ? rgba("#ffffff", a) : rgba(C.dim, a * 0.8);
      ctx.beginPath(); ctx.arc(bx, by, (lit > 0.5 ? 1.8 : 1.3) * (1 + big), 0, 7); ctx.fill();
      if (big > 0.05) {
        const lx = x + Math.cos(an) * (R + 16 + 8 * big), ly = y + Math.sin(an) * (R + 16 + 8 * big);
        ctx.save(); ctx.globalCompositeOperation = "source-over";
        text(D.capShort[i]!, lx, ly, Math.max(8.5, 9.5 * z), rgba(lit > 0.5 ? (key ? "#fff1a8" : "#ffd2bf") : C.dim, big * a * (lit > 0.5 ? 1 : 0.6)));
        ctx.restore();
      }
    }
    ctx.globalCompositeOperation = "source-over";
    if (root.dataset.phase === "aim" || root.dataset.phase === "pull") {
      // the band
      const gx = sx(L.TX), gy = sy(L.GY - 95);
      const d = Math.hypot(x - gx, y - gy);
      if (d > 4) {
        ctx.strokeStyle = rgba(C.hot, 0.5); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(gx - 40 * z, gy); ctx.lineTo(x, y); ctx.lineTo(gx + 40 * z, gy); ctx.stroke();
      }
      ui.hint.style.left = `${x}px`;
      ui.hint.style.top = portrait ? `${y + 56 * z + 18}px` : `${y - 56 * z - 34}px`;
    }
  }

  function drawFindings(t: number) {
    const a = F("findings").v, rk = F("rank").v;
    const any = Math.max(a, rk);
    if (any < 0.01) return;
    V.findings.slice(0, 2).forEach((f, i) => {
      const [cx, cy] = crystalXY(i);
      const x = sx(cx), y = sy(cy);
      const big = i === 0;
      const s = px(big ? 54 : 34, big ? 34 : 22) * (0.92 + 0.08 * Math.sin(t * 0.002 + i));
      const col = f.sev === "HIGH" ? C.bad : C.sink;
      if (a > 0.01) {
        bloom(x, y, s * 3, col, 0.45 * a);
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4 + t * 0.0002);
        const gr = ctx.createLinearGradient(-s, -s, s, s);
        gr.addColorStop(0, rgba("#ffe0d6", 0.9 * a)); gr.addColorStop(0.45, rgba(col, 0.85 * a)); gr.addColorStop(1, rgba("#2a0805", 0.9 * a));
        ctx.fillStyle = gr; ctx.fillRect(-s * 0.7, -s * 0.7, s * 1.4, s * 1.4);
        ctx.strokeStyle = rgba("#ffffff", 0.5 * a); ctx.lineWidth = 1; ctx.strokeRect(-s * 0.7, -s * 0.7, s * 1.4, s * 1.4);
        ctx.restore();
        text(f.sev, x, y + s + px(22, 15), px(15, 11), rgba(col, a), "center", SANS, "800");
        text(f.rule, x, y + s + px(42, 30), px(13, 10), rgba(C.fg, a));
        text(`confidence ${f.conf}`, x, y + s + px(60, 44), px(11.5, 9.5), rgba(C.dim, a));
      }
      if (rk > 0.01) {
        const R = big ? px(130, 82) : px(74, 48);
        const T = F("rankT").v;
        ctx.lineWidth = big ? px(14, 9) : px(9, 6);
        ctx.strokeStyle = rgba(C.fg, 0.08 * rk);
        ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.stroke();
        let acc = -Math.PI / 2;
        const cols: Record<string, string> = { severity: C.bad, analysis_kind: C.hot, evidence: C.ssa, exposure: C.src, confidence: C.san };
        let left = T * f.score;
        for (const p of f.parts) {
          if (!p.n) continue;
          const len = (p.n / 100) * Math.PI * 2;
          const end = acc + len * clamp(left / p.n);
          left -= p.n;
          if (end > acc + 0.01) {
            ctx.strokeStyle = rgba(cols[p.key] ?? C.fg, rk);
            ctx.beginPath(); ctx.arc(x, y, R, acc, end - 0.02); ctx.stroke();
          }
          if (big && T > 0.95) {
            const mid = acc + len / 2, lx = x + Math.cos(mid) * (R + px(30, 22)), ly = y + Math.sin(mid) * (R + px(30, 22));
            text(`+${p.n} ${p.key === "analysis_kind" ? "analysis" : p.key}`, lx, ly, px(12, 9.5), rgba(cols[p.key] ?? C.fg, rk), Math.cos(mid) > 0.2 ? "left" : Math.cos(mid) < -0.2 ? "right" : "center");
          }
          acc += len;
        }
        text(String(big ? counters.rank : counters.rank2), x, y + 2, big ? px(78, 44) : px(40, 24), rgba(C.fg, rk), "center", SANS, "800");
        text(f.rule, x, y + R + px(28, 20), px(12, 9.5), rgba(C.dim, rk));
      }
    });
  }

  function drawSphere(t: number) {
    const a = F("sphere").v;
    if (a < 0.01) return;
    const x = sx(0), y = sy(-10), R = px(220, 130);
    const broken = V.verify.triggered;
    const gr = ctx.createRadialGradient(x - R * 0.35, y - R * 0.4, R * 0.1, x, y, R);
    gr.addColorStop(0, rgba("#bcd6ff", 0.12 * a)); gr.addColorStop(0.7, rgba("#10182a", 0.35 * a)); gr.addColorStop(1, rgba("#9ec3ff", 0.18 * a));
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fill();
    ctx.strokeStyle = rgba("#bcd6ff", 0.45 * a); ctx.lineWidth = 1.5; ctx.stroke();
    ctx.strokeStyle = rgba("#ffffff", 0.3 * a); ctx.beginPath(); ctx.arc(x, y, R * 0.92, Math.PI * 1.1, Math.PI * 1.45); ctx.stroke();
    text(`sandbox · ${V.verify.backend}`, x, y - R - px(18, 14), px(12.5, 10), rgba("#bcd6ff", a));
    // hardening primitives, as beads under the sphere
    const pr = V.verify.prims;
    pr.forEach((p, i) => {
      const an = Math.PI / 2 + ((i - (pr.length - 1) / 2) / pr.length) * 1.6;
      const bx = x + Math.cos(an) * (R + px(16, 12)), by = y + Math.sin(an) * (R + px(16, 12));
      ctx.fillStyle = p.on ? rgba(C.san, a) : rgba(C.dim, 0.5 * a);
      ctx.beginPath(); ctx.arc(bx, by, 3.2, 0, 7); ctx.fill();
      if (cam.z.v > 0.55) text(p.n, bx, by + px(16, 12), px(10.5, 8.5), rgba(p.on ? C.san : C.dim, 0.8 * a));
    });
    // the payload flies in from the left, the benign twin from the right
    const pay = F("pay").v;
    const flyTxt = (s: string, k: number, from: number, col: string) => {
      if (k <= 0 || k >= 1) return;
      const wx0 = lerp(from, -150 * Math.sign(from) * -1, k);
      const X = sx(wx0), Y = sy(-10 + Math.sin(k * 3) * 10);
      bloom(X, Y, px(40, 24), col, 0.9 * a);
      text(s, X - Math.sign(from) * -px(16, 10), Y, px(14, 11), rgba(col, a), from < 0 ? "right" : "left");
    };
    flyTxt(D.payload, pay, -760, C.hot);
    flyTxt(D.benign, F("ben").v, 760, C.src);
    const out = F("out").v * a;
    if (out > 0.01) {
      text("$ shell output", x - R * 0.55, y - R * 0.28, px(12, 9.5), rgba(C.dim, out), "left");
      text(broken ? D.marker : "(no marker)", x - R * 0.55, y - R * 0.08, px(19, 13), rgba(broken ? C.bad : C.san, out), "left", MONO, "700");
      if (V.verify.differential) text("benign run: no marker", x - R * 0.55, y + R * 0.12, px(12, 9.5), rgba(C.src, F("out2").v * a), "left");
      text(`sink reached ${V.verify.sinkHit ? "yes" : "no"} · exit ${V.verify.exit ?? "–"}`, x - R * 0.55, y + R * 0.3, px(11.5, 9.5), rgba(C.fg, 0.6 * out), "left");
    }
    if (crack.length) {
      ctx.strokeStyle = rgba(C.bad, 0.9 * a); ctx.lineWidth = 1.4;
      for (const c of crack) {
        const n = Math.max(1, Math.floor(c.pts.length * c.t));
        ctx.beginPath(); ctx.moveTo(sx(c.pts[0]![0]), sy(c.pts[0]![1]));
        for (let i = 1; i < n; i++) ctx.lineTo(sx(c.pts[i]![0]), sy(c.pts[i]![1]));
        ctx.stroke();
      }
      bloom(sx(-150), sy(-10), px(120, 70), C.bad, 0.35 * a * (0.8 + 0.2 * Math.sin(t * 0.008)));
    }
    const st = F("stamp").v * a;
    if (st > 0.01) {
      const ok = V.verify.status === "Confirmed";
      const label = ok ? "CONFIRMED" : "NOT CONFIRMED";
      ctx.save(); ctx.translate(x + R * 0.38, y + R * 0.55); ctx.rotate(-0.12);
      const sc = 1 + (1 - st) * 0.8; ctx.scale(sc, sc);
      const fs = px(26, 16);
      ctx.font = `800 ${fs}px ${SANS}`;
      const w = ctx.measureText(label).width + fs * 1.2;
      ctx.strokeStyle = rgba(ok ? C.bad : C.san, st); ctx.lineWidth = 3;
      ctx.strokeRect(-w / 2, -fs * 0.9, w, fs * 1.8);
      text(label, 0, 1, fs, rgba(ok ? C.bad : C.san, st), "center", SANS, "800");
      ctx.restore();
    }
  }

  function drawParts(dt: number) {
    ctx.globalCompositeOperation = "lighter";
    const z = cam.z.v;
    parts = parts.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) return false;
      p.vx *= Math.exp(-p.drag * dt); p.vy *= Math.exp(-p.drag * dt);
      p.vy += p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const k = p.life / p.max;
      bloom(sx(p.x), sy(p.y), (p.r * 3 * z + 2) * (0.5 + k), p.col, k);
      return true;
    });
    ctx.globalCompositeOperation = "source-over";
  }

  // ── Loop ─────────────────────────────────────────────────────────────────
  let last = 0, visible = true, raf = 0;
  function frame(t: number) {
    raf = 0;
    const dt = Math.min(0.25, last ? (t - last) / 1000 : 0.016);
    last = t; now = t;
    // tweens
    const active = tweens; tweens = [];
    for (const tw of active) {
      if (tw.tok !== token) continue;
      const k = clamp((t - tw.t0) / tw.dur);
      tw.fn(k);
      if (k >= 1) tw.done(); else tweens.push(tw);
    }
    // springs, in small steps so a slow frame catches up instead of lagging
    const steps = Math.max(1, Math.ceil(dt / (1 / 90)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) stepAll(h);
    shake *= Math.exp(-dt * 6);
    shakeX = (Math.random() - 0.5) * shake; shakeY = (Math.random() - 0.5) * shake;
    draw(t, dt);
    if (visible) raf = requestAnimationFrame(frame);
  }
  function stepAll(dt: number) {
    const stepEnt = (e: Ent) => {
      if (e.wp > 0) e.wp -= dt; else { e.x.step(dt); e.y.step(dt); }
      if (e.wa > 0) e.wa -= dt; else e.a.step(dt);
    };
    for (const g of glyphs) { stepEnt(g); if (g.wp <= 0) g.m.step(dt); }
    for (const s of stars) stepEnt(s);
    for (const n of nodes) { stepEnt(n); n.sc.step(dt); }
    for (const e of edges) { if (e.w > 0) e.w -= dt; else e.a.step(dt); }
    for (const k in fx) fx[k]!.step(dt);
    comet.x.step(dt); comet.y.step(dt); comet.a.step(dt); comet.halo.step(dt); comet.rot.step(dt);
    comet.lit.forEach((l) => l.step(dt));
    fitBox(curBox());
    cam.x.step(dt); cam.y.step(dt); cam.z.step(dt);
  }
  function draw(t: number, dt: number) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (bg) ctx.drawImage(bg, 0, 0, W, H);
    drawFar(t);
    drawStars(t);
    drawCode();
    drawCfg(t);
    drawLens(t);
    drawAlias();
    drawBoundsTypes();
    drawSymex();
    drawFindings(t);
    drawSphere(t);
    drawComet(t);
    drawParts(dt);
  }
  function kick() { if (!raf && visible) { last = 0; raf = requestAnimationFrame(frame); } }

  function resize() {
    const r = stage!.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas!.width = W * dpr; canvas!.height = H * dpr;
    relayout();
    applyBeatPositionsOnly();
    paintBg();
    fitBox(curBox(), true);
  }
  // on resize, keep the beat but move homes to the new layout without delays
  function applyBeatPositionsOnly() {
    const b = beat, keep = camBox;
    applyBeat(b);
    camBox = keep;
    for (const e of [...glyphs, ...stars, ...nodes]) { e.wp = 0; e.wa = 0; }
    for (const e of edges) e.w = 0;
  }

  new ResizeObserver(() => resize()).observe(stage);
  new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); if (visible) kick(); }).observe(stage);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) kick(); });

  // ── Start ────────────────────────────────────────────────────────────────
  build();
  root.dataset.variant = vk;
  const startId = location.hash.slice(1);
  const startAt = D.beats.findIndex((b) => b.id === startId);
  resize();
  const first = startAt > 0 ? startAt : 0;
  applyBeat(first);
  for (const e of [...glyphs, ...stars, ...nodes]) { e.x.snap(); e.y.snap(); e.a.snap(); e.wp = 0; e.wa = 0; }
  for (const g of glyphs) g.m.snap();
  for (const n of nodes) n.sc.snap();
  for (const e of edges) { e.a.snap(); e.w = 0; }
  for (const k in fx) fx[k]!.snap();
  fitBox(curBox(), true);
  void go(first);
  kick();
}
