/**
 * A tiny, honest model of what happens to one request on /thumb/<name>:
 * Werkzeug routing, the Python string work in app.py, and how /bin/sh then
 * splits the command line. It runs in the browser so a visitor can try their
 * own input. Command output is simulated (nothing is executed anywhere); the
 * shell grammar it follows is POSIX sh: quotes, backslashes, ; & && || |,
 * comments, $((arithmetic)), $(...) and `...`.
 */

export type Variant = "vuln" | "fixed";

/** Python's html.escape(s, quote=True). */
export function htmlEscape(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
}

/** Python's shlex.quote. */
export function shlexQuote(s: string): string {
  if (!s) return "''";
  if (!/[^\w@%+=:,./-]/.test(s.replace(/[^\x00-\x7f]/g, "~"))) return s;
  return "'" + s.replace(/'/g, "'\"'\"'") + "'";
}

/** Python's repr() of a str, enough for printable input. */
export function pyRepr(s: string): string {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = "";
  for (const ch of s) {
    if (ch === "\\") out += "\\\\";
    else if (ch === q) out += "\\" + q;
    else if (ch === "\n") out += "\\n";
    else if (ch === "\t") out += "\\t";
    else out += ch;
  }
  return q + out + q;
}

/** What the address bar sends for a path segment. */
export function urlPath(s: string): string {
  let out = "";
  for (const ch of s) {
    if (ch === " ") out += "%20";
    else if ('#?%"<>`{}'.includes(ch)) out += "%" + ch.charCodeAt(0).toString(16).toUpperCase();
    else if (ch.charCodeAt(0) > 126 || ch.charCodeAt(0) < 32) out += encodeURIComponent(ch);
    else out += ch;
  }
  return out;
}

// ── /bin/sh ──────────────────────────────────────────────────────────────────

export type Cmd = {
  argv: string[];
  /** The command as written, after the previous operator. */
  raw: string;
  /** Operator that follows it: ";", "&", "&&", "||", "|" or "". */
  op: string;
  /** Command substitutions inside its words, each already run. */
  subs: Run[];
  ran: boolean;
  status: number;
  out: string[];
  err: string[];
};
export type Run = { cmds: Cmd[]; comment: string; out: string[]; err: string[] };

const FILES: Record<string, string> = {
  "/etc/passwd": "root:x:0:0:root:/root:/bin/sh\napp:x:1000:1000::/srv/app:/bin/sh",
  "/etc/hostname": "thumbs-7f9c",
  "app.py": "import html\nimport subprocess\n…",
  "/etc/os-release": 'PRETTY_NAME="Debian GNU/Linux 12 (bookworm)"',
};

function arith(src: string): string {
  let i = 0;
  const s = src.replace(/\s+/g, "");
  if (!/^[\d+\-*/%()]*$/.test(s)) return "0";
  const num = (): number => {
    if (s[i] === "(") { i++; const v = add(); i++; return v; }
    if (s[i] === "-") { i++; return -num(); }
    let t = "";
    while (i < s.length && /\d/.test(s[i]!)) t += s[i++];
    return t ? parseInt(t, 10) : 0;
  };
  const mul = (): number => {
    let v = num();
    while (s[i] === "*" || s[i] === "/" || s[i] === "%") {
      const o = s[i++]; const r = num();
      v = o === "*" ? v * r : r === 0 ? 0 : o === "/" ? Math.trunc(v / r) : v % r;
    }
    return v;
  };
  const add = (): number => {
    let v = mul();
    while (s[i] === "+" || s[i] === "-") { const o = s[i++]; const r = mul(); v = o === "+" ? v + r : v - r; }
    return v;
  };
  return String(add());
}

function exec(argv: string[]): { status: number; out: string[]; err: string[] } {
  const [c = "", ...a] = argv;
  const name = c.split("/").pop() ?? c;
  switch (name) {
    case "convert":
      return { status: 1, out: [], err: a[0] !== undefined ? [`convert: unable to open image '${a[0]}': No such file or directory`] : ["convert: no images defined"] };
    case "echo": {
      const n = a[0] === "-n";
      return { status: 0, out: [(n ? a.slice(1) : a).join(" ")], err: [] };
    }
    case "printf": return { status: 0, out: [a.join(" ")], err: [] };
    case "id": return { status: 0, out: ["uid=1000(app) gid=1000(app) groups=1000(app)"], err: [] };
    case "whoami": return { status: 0, out: ["app"], err: [] };
    case "uname": return { status: 0, out: [a.includes("-a") ? "Linux thumbs-7f9c 6.1.0-18-amd64 #1 SMP x86_64 GNU/Linux" : "Linux"], err: [] };
    case "hostname": return { status: 0, out: ["thumbs-7f9c"], err: [] };
    case "pwd": return { status: 0, out: ["/srv/app"], err: [] };
    case "ls": return { status: 0, out: ["app.py  static  thumb.png"], err: [] };
    case "date": return { status: 0, out: ["Wed Dec  9 13:13:16 UTC 2026"], err: [] };
    case "env": case "printenv": return { status: 0, out: ["PATH=/usr/local/bin:/usr/bin:/bin", "HOME=/srv/app", "FLASK_APP=app.py"], err: [] };
    case "cat": case "head": case "tail": {
      const f = a.find((x) => !x.startsWith("-"));
      if (f === undefined) return { status: 0, out: [], err: [] };
      const body = FILES[f];
      return body === undefined ? { status: 1, out: [], err: [`${name}: ${f}: No such file or directory`] } : { status: 0, out: body.split("\n"), err: [] };
    }
    case "true": case ":": case "sleep": case "touch": case "rm": case "mkdir": case "cd": case "export":
      return { status: 0, out: [], err: [] };
    case "false": return { status: 1, out: [], err: [] };
    case "curl": case "wget": case "nc": case "bash": case "sh": case "python": case "python3":
      return { status: 0, out: [`(${name} would run here)`], err: [] };
    case "": return { status: 0, out: [], err: [] };
    default:
      return { status: 127, out: [], err: [`sh: 1: ${c}: not found`] };
  }
}

/** Parse and "run" one sh -c command line. */
export function sh(line: string, depth = 0): Run {
  const cmds: Cmd[] = [];
  let words: string[] = [];
  let word: string | null = null;
  let raw = "";
  let subs: Run[] = [];
  let comment = "";
  let i = 0;
  const endWord = () => { if (word !== null) words.push(word); word = null; };
  const endCmd = (op: string) => {
    endWord();
    if (words.length || raw.trim()) cmds.push({ argv: words, raw: raw.trim(), op, subs, ran: false, status: 0, out: [], err: [] });
    else if (cmds.length && op) cmds[cmds.length - 1]!.op = op;
    words = []; raw = ""; subs = [];
  };
  const sub = (inner: string): string => {
    if (depth > 3) return "";
    const r = sh(inner, depth + 1);
    subs.push(r);
    return r.out.join(" ").replace(/\s+$/, "");
  };
  const dollar = (): string => {
    // at s[i] === "$"
    if (line.startsWith("$((", i)) {
      const end = line.indexOf("))", i + 3);
      const body = end < 0 ? line.slice(i + 3) : line.slice(i + 3, end);
      raw += end < 0 ? line.slice(i) : line.slice(i, end + 2);
      i = end < 0 ? line.length : end + 2;
      return arith(body);
    }
    if (line[i + 1] === "(") {
      let d = 1, j = i + 2;
      while (j < line.length && d) { if (line[j] === "(") d++; else if (line[j] === ")") d--; j++; }
      const inner = line.slice(i + 2, d ? j : j - 1);
      raw += line.slice(i, j); i = j;
      return sub(inner);
    }
    const m = /^\$(\{[^}]*\}|[A-Za-z_][A-Za-z0-9_]*|[0-9#?$!@*-])/.exec(line.slice(i));
    if (m) {
      raw += m[0]; i += m[0].length;
      const n = m[1]!.replace(/[{}]/g, "");
      return n === "HOME" ? "/srv/app" : n === "PATH" ? "/usr/local/bin:/usr/bin:/bin" : n === "USER" ? "app" : n === "$" ? "4242" : n === "0" ? "sh" : n === "?" ? "0" : "";
    }
    raw += "$"; i++;
    return "$";
  };
  while (i < line.length) {
    const ch = line[i]!;
    if (ch === " " || ch === "\t") { endWord(); raw += ch; i++; continue; }
    if (ch === "\n") { endCmd(";"); i++; continue; }
    if (ch === "#" && word === null) { comment = line.slice(i); break; }
    if (ch === ";") { endCmd(line[i + 1] === ";" ? ";;" : ";"); i += line[i + 1] === ";" ? 2 : 1; continue; }
    if (ch === "&" || ch === "|") {
      const two = line[i + 1] === ch;
      endCmd(two ? ch + ch : ch);
      i += two ? 2 : 1;
      continue;
    }
    if (ch === ">" || ch === "<") {
      // Redirections: keep them out of argv; the target word is swallowed.
      endWord();
      let j = i + 1;
      if (line[j] === ">" || line[j] === "&") j++;
      while (line[j] === " ") j++;
      let k = j;
      while (k < line.length && !" \t;&|<>".includes(line[k]!)) k++;
      raw += line.slice(i, k); i = k;
      continue;
    }
    if (ch === "(" || ch === ")") { endWord(); raw += ch; i++; continue; }
    if (ch === "'") {
      const end = line.indexOf("'", i + 1);
      const body = end < 0 ? line.slice(i + 1) : line.slice(i + 1, end);
      word = (word ?? "") + body;
      raw += end < 0 ? line.slice(i) : line.slice(i, end + 1);
      i = end < 0 ? line.length : end + 1;
      continue;
    }
    if (ch === '"') {
      raw += ch; i++;
      word = word ?? "";
      while (i < line.length && line[i] !== '"') {
        const c2 = line[i]!;
        if (c2 === "\\" && i + 1 < line.length && '$`"\\\n'.includes(line[i + 1]!)) { word += line[i + 1]; raw += line.slice(i, i + 2); i += 2; continue; }
        if (c2 === "$") { word += dollar(); continue; }
        if (c2 === "`") {
          const end = line.indexOf("`", i + 1);
          const inner = end < 0 ? line.slice(i + 1) : line.slice(i + 1, end);
          raw += end < 0 ? line.slice(i) : line.slice(i, end + 1);
          i = end < 0 ? line.length : end + 1;
          word += sub(inner);
          continue;
        }
        word += c2; raw += c2; i++;
      }
      if (i < line.length) { raw += '"'; i++; }
      continue;
    }
    if (ch === "\\") { word = (word ?? "") + (line[i + 1] ?? ""); raw += line.slice(i, i + 2); i += 2; continue; }
    if (ch === "$") { const v = dollar(); word = (word ?? "") + v; continue; }
    if (ch === "`") {
      const end = line.indexOf("`", i + 1);
      const inner = end < 0 ? line.slice(i + 1) : line.slice(i + 1, end);
      raw += end < 0 ? line.slice(i) : line.slice(i, end + 1);
      i = end < 0 ? line.length : end + 1;
      word = (word ?? "") + sub(inner);
      continue;
    }
    word = (word ?? "") + ch; raw += ch; i++;
  }
  endCmd("");
  // Run, honouring && and ||.
  const out: string[] = [];
  const err: string[] = [];
  let last = 0;
  let prevOp = ";";
  for (const c of cmds) {
    const run = prevOp === "&&" ? last === 0 : prevOp === "||" ? last !== 0 : true;
    prevOp = c.op || ";";
    if (!run) continue;
    // Variable assignments alone, like X=1, are not commands.
    const argv = c.argv.slice(c.argv.findIndex((w) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(w)) >>> 0);
    const r = exec(argv);
    c.ran = true; c.status = r.status; c.out = r.out; c.err = r.err;
    if (c.op !== "|") out.push(...r.out);
    err.push(...r.err);
    last = r.status;
  }
  return { cmds, comment, out, err };
}

// ── The route ────────────────────────────────────────────────────────────────

export type Trace = {
  url: string;
  status: 200 | 404;
  why404?: string;
  name: string;
  appended: boolean;
  named: string;
  safe: string;
  cmd: string;
  run: Run | null;
  /** Commands the shell ran that app.py never wrote. */
  injected: Cmd[];
  /** True when one of them was a real program the shell found. */
  pwned: boolean;
};

export function request(name: string, v: Variant): Trace {
  const url = "/thumb/" + urlPath(name);
  const base: Omit<Trace, "status"> = { url, name, appended: false, named: name, safe: "", cmd: "", run: null, injected: [], pwned: false };
  if (!name) return { ...base, status: 404, why404: "<name> can't be empty" };
  if (name.includes("/")) return { ...base, status: 404, why404: "<name> can't contain /" };
  const appended = !name.endsWith(".jpg");
  const named = appended ? name + ".jpg" : name;
  const safe = v === "vuln" ? htmlEscape(named) : shlexQuote(named);
  const cmd = "convert " + safe + " thumb.png";
  const run = sh(cmd);
  const all: Cmd[] = [];
  const walk = (r: Run) => r.cmds.forEach((c) => { all.push(c); c.subs.forEach(walk); });
  walk(run);
  const first = run.cmds[0];
  const injected = all.filter((c) => c !== first && c.ran && c.argv.length);
  const pwned = injected.some((c) => c.status !== 127);
  return { ...base, status: 200, appended, named, safe, cmd, run, injected, pwned };
}
