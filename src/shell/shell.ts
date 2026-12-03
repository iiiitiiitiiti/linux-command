import {
  buildFs,
  cloneNode,
  getNode,
  joinPath,
  modeString,
  normalize,
  sizeOf,
  splitPath,
  type DirNode,
  type FsSpec,
  type Node,
} from "./fs";
import { COMMAND_HELP } from "../data/commands";

/** 打ったあとも続く状態。抜け方を練習するために再現する */
export type Mode = null | { kind: "less" } | { kind: "vim"; file: string } | { kind: "follow" };

export type Parsed = {
  name: string;
  /** -la は l と a に分ける。--help は "help" */
  flags: Set<string>;
  /** フラグでない引数（展開後） */
  operands: string[];
  /** operands を絶対パスにしたもの */
  paths: string[];
};

export type RunResult = {
  out: string;
  err: string;
  code: number;
  clear?: boolean;
  mode?: Mode;
  parsed: Parsed[];
};

type Ctx = { args: string[]; stdin: string | null; sh: Shell };
type CmdResult = { out?: string; err?: string; code?: number; clear?: boolean; mode?: Mode };
type Cmd = (ctx: Ctx) => CmdResult;

type Token = { t: "word"; v: string; glob: boolean } | { t: "op"; v: string };

type Process = { pid: number; user: string; cmd: string; cpu: string; mem: string };

const USER = "you";
const HOST = "server";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const BLUE = "\x1b[1;34m";
const GREEN = "\x1b[1;32m";
const RESET = "\x1b[0m";

export type Snapshot = { root: DirNode; cwd: string[]; env: Record<string, string>; procs: Process[] };

const DEFAULT_PROCS: Process[] = [
  { pid: 1, user: "root", cmd: "/sbin/init", cpu: "0.0", mem: "0.3" },
  { pid: 612, user: "root", cmd: "sshd: /usr/sbin/sshd -D", cpu: "0.0", mem: "0.2" },
  { pid: 845, user: "root", cmd: "nginx: master process /usr/sbin/nginx", cpu: "0.0", mem: "0.1" },
  { pid: 846, user: "www-data", cmd: "nginx: worker process", cpu: "0.1", mem: "0.4" },
  { pid: 1203, user: USER, cmd: "node server.js", cpu: "2.4", mem: "3.8" },
  { pid: 1388, user: USER, cmd: "-bash", cpu: "0.0", mem: "0.1" },
];

export class Shell {
  root: DirNode;
  cwd: string[];
  home = ["home", USER];
  env: Record<string, string>;
  history: string[] = [];
  procs: Process[];
  /** シェルの外の操作（Tab・↑・Ctrl+C・q・:q!）をした印。レッスンの判定に使う */
  marks = { tab: false, historyUp: false, ctrlC: false, lessQuit: false, vimQuit: false };

  constructor(spec: FsSpec, cwd = "/home/you") {
    this.root = buildFs({ "/home/you": null, "/tmp": null, "/var/log": null, ...spec });
    this.cwd = normalize(cwd);
    this.env = {
      HOME: "/home/you",
      USER,
      PATH: "/usr/local/bin:/usr/bin:/bin",
      SHELL: "/bin/bash",
      LANG: "ja_JP.UTF-8",
    };
    this.procs = DEFAULT_PROCS.map((p) => ({ ...p }));
  }

  snapshot(): Snapshot {
    return {
      root: cloneNode(this.root),
      cwd: [...this.cwd],
      env: { ...this.env },
      procs: this.procs.map((p) => ({ ...p })),
    };
  }

  restore(s: Snapshot): void {
    this.root = cloneNode(s.root);
    this.cwd = [...s.cwd];
    this.env = { ...s.env };
    this.procs = s.procs.map((p) => ({ ...p }));
  }

  prompt(): string {
    return `${USER}@${HOST}:${this.displayPath(this.cwd)}$`;
  }

  displayPath(parts: string[]): string {
    const p = joinPath(parts);
    const home = joinPath(this.home);
    if (p === home) return "~";
    if (p.startsWith(home + "/")) return "~" + p.slice(home.length);
    return p;
  }

  pwd(): string {
    return joinPath(this.cwd);
  }

  resolve(path: string): string[] {
    if (path.startsWith("/")) return normalize(path);
    return normalize(joinPath(this.cwd) + "/" + path);
  }

  node(path: string): Node | undefined {
    return getNode(this.root, this.resolve(path));
  }

  /** テストとレッスンの判定用: 絶対パスか cwd からのパスで中身を読む */
  read(path: string): string | undefined {
    const n = this.node(path);
    return n?.kind === "file" ? n.content : undefined;
  }

  run(line: string): RunResult {
    const trimmed = line.trim();
    const parsed: Parsed[] = [];
    if (trimmed === "") return { out: "", err: "", code: 0, parsed };
    this.history.push(trimmed);

    let tokens: Token[];
    try {
      tokens = tokenize(trimmed, this.env);
    } catch (e) {
      return { out: "", err: `bash: ${(e as Error).message}\n`, code: 2, parsed };
    }

    // ; と && で区切る
    const lists: { tokens: Token[]; op: string }[] = [];
    let cur: Token[] = [];
    for (const tk of tokens) {
      if (tk.t === "op" && (tk.v === "&&" || tk.v === ";")) {
        lists.push({ tokens: cur, op: tk.v });
        cur = [];
      } else cur.push(tk);
    }
    lists.push({ tokens: cur, op: ";" });

    let out = "";
    let err = "";
    let code = 0;
    let clear = false;
    let mode: Mode = null;
    let prevOp = ";";
    for (const item of lists) {
      if (prevOp === "&&" && code !== 0) break;
      prevOp = item.op;
      if (item.tokens.length === 0) {
        if (item.op === "&&" || lists.length > 1) {
          if (item !== lists[lists.length - 1] || item.op === "&&") {
            err += "bash: syntax error near unexpected token `&&'\n";
            code = 2;
            break;
          }
        }
        continue;
      }
      const r = this.runPipeline(item.tokens, parsed);
      if (r.clear) {
        clear = true;
        out = "";
        err = "";
      }
      out += r.out ?? "";
      err += r.err ?? "";
      code = r.code ?? 0;
      if (r.mode) mode = r.mode;
    }
    return { out, err, code, clear, mode, parsed };
  }

  private runPipeline(tokens: Token[], parsed: Parsed[]): CmdResult {
    const segments: Token[][] = [[]];
    for (const tk of tokens) {
      if (tk.t === "op" && tk.v === "|") segments.push([]);
      else segments[segments.length - 1].push(tk);
    }
    if (segments.some((s) => s.length === 0)) {
      return { err: "bash: syntax error near unexpected token `|'\n", code: 2 };
    }

    let stdin: string | null = null;
    let err = "";
    let last: CmdResult = {};
    for (let i = 0; i < segments.length; i++) {
      const r = this.runSimple(segments[i], stdin, parsed);
      err += r.err ?? "";
      stdin = r.out ?? "";
      last = r;
    }
    return { out: last.out ?? "", err, code: last.code ?? 0, clear: last.clear, mode: last.mode };
  }

  private runSimple(tokens: Token[], stdin: string | null, parsed: Parsed[]): CmdResult {
    const words: string[] = [];
    let outFile: { path: string; append: boolean } | null = null;
    let inFile: string | null = null;

    for (let i = 0; i < tokens.length; i++) {
      const tk = tokens[i];
      if (tk.t === "op") {
        const target = tokens[i + 1];
        if (!target || target.t !== "word") {
          return { err: "bash: syntax error near unexpected token `newline'\n", code: 2 };
        }
        i++;
        const path = this.expandTilde(target.v);
        if (tk.v === ">" || tk.v === ">>") outFile = { path, append: tk.v === ">>" };
        else if (tk.v === "<") inFile = path;
        continue;
      }
      const w = tk.glob ? this.expandTilde(tk.v) : tk.v;
      if (tk.glob && /[*]/.test(w)) words.push(...this.glob(w));
      else words.push(w);
    }

    if (words.length === 0) return {};

    // NAME=value だけの行
    const assign = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(words[0]);
    if (assign && words.length === 1) {
      this.env[assign[1]] = assign[2];
      return {};
    }

    if (inFile !== null) {
      const n = this.node(inFile);
      if (!n) return { err: `bash: ${inFile}: No such file or directory\n`, code: 1 };
      if (n.kind === "dir") return { err: `bash: ${inFile}: Is a directory\n`, code: 1 };
      stdin = n.content;
    }

    const [name, ...args] = words;
    parsed.push(this.describe(name, args));

    let r: CmdResult;
    if (args.includes("--help") && COMMAND_HELP[name]) {
      r = { out: COMMAND_HELP[name].help + "\n" };
    } else if (name.includes("/")) {
      r = this.execFile(name);
    } else {
      const cmd = COMMANDS[name];
      r = cmd ? cmd({ args, stdin, sh: this }) : { err: `bash: ${name}: command not found\n`, code: 127 };
    }

    if (outFile) {
      const w = this.writeFile(outFile.path, r.out ?? "", outFile.append);
      if (w) return { err: (r.err ?? "") + w, code: 1 };
      return { err: r.err, code: r.code };
    }
    return r;
  }

  describe(name: string, args: string[]): Parsed {
    const flags = new Set<string>();
    const operands: string[] = [];
    let endOfFlags = false;
    for (const a of args) {
      if (!endOfFlags && a === "--") endOfFlags = true;
      else if (!endOfFlags && a.startsWith("--") && a.length > 2) flags.add(a.slice(2));
      else if (!endOfFlags && a.startsWith("-") && a.length > 1 && !/^-\d+$/.test(a)) {
        for (const ch of a.slice(1)) flags.add(ch);
      } else if (!endOfFlags && /^-\d+$/.test(a)) flags.add("n");
      else operands.push(a);
    }
    return { name, flags, operands, paths: operands.map((o) => joinPath(this.resolve(o))) };
  }

  expandTilde(w: string): string {
    if (w === "~") return joinPath(this.home);
    if (w.startsWith("~/")) return joinPath(this.home) + w.slice(1);
    return w;
  }

  /** 最後の部品だけ * を展開する（css/*.css、*.txt など） */
  glob(pattern: string): string[] {
    const slash = pattern.lastIndexOf("/");
    const dirPart = slash >= 0 ? pattern.slice(0, slash + 1) : "";
    const base = slash >= 0 ? pattern.slice(slash + 1) : pattern;
    if (dirPart.includes("*")) return [pattern];
    const dir = this.node(dirPart === "" ? "." : dirPart);
    if (!dir || dir.kind !== "dir") return [pattern];
    const re = new RegExp("^" + base.split("*").map(escapeRe).join(".*") + "$");
    const names = Object.keys(dir.children)
      .filter((n) => re.test(n) && (base.startsWith(".") || !n.startsWith(".")))
      .sort(compareNames);
    return names.length ? names.map((n) => dirPart + n) : [pattern];
  }

  /** 書けなかったときはエラー文を返す */
  writeFile(path: string, content: string, append: boolean): string | null {
    const parts = this.resolve(path);
    const parent = getNode(this.root, parts.slice(0, -1));
    if (!parent || parent.kind !== "dir") return `bash: ${path}: No such file or directory\n`;
    const name = parts[parts.length - 1];
    const existing = parent.children[name];
    if (existing?.kind === "dir") return `bash: ${path}: Is a directory\n`;
    if (existing && !(existing.mode & 0o200)) return `bash: ${path}: Permission denied\n`;
    if (existing && append) {
      existing.content += content;
      existing.mtime = Date.now();
    } else if (existing) {
      existing.content = content;
      existing.mtime = Date.now();
    } else {
      parent.children[name] = { kind: "file", content, mode: 0o644, mtime: Date.now() };
    }
    return null;
  }

  private execFile(path: string): CmdResult {
    const n = this.node(path);
    if (!n) return { err: `bash: ${path}: No such file or directory\n`, code: 127 };
    if (n.kind === "dir") return { err: `bash: ${path}: Is a directory\n`, code: 126 };
    if (!(n.mode & 0o100)) return { err: `bash: ${path}: Permission denied\n`, code: 126 };
    let out = "";
    let err = "";
    for (const raw of n.content.split("\n")) {
      const line = raw.trim();
      if (line === "" || line.startsWith("#")) continue;
      const r = this.runNested(line);
      out += r.out;
      err += r.err;
    }
    return { out, err };
  }

  /** スクリプトの中の行。履歴には残さない */
  private runNested(line: string): RunResult {
    const before = this.history.length;
    const r = this.run(line);
    this.history.length = before;
    return r;
  }

  /** Tab 補完。候補が1つなら補い、複数なら共通部分まで補って候補を返す */
  complete(line: string): { line: string; candidates: string[] } {
    const m = /(\S*)$/.exec(line);
    const word = m ? m[1] : "";
    const head = line.slice(0, line.length - word.length);
    const isCommand = head.trim() === "" || /[|;&]\s*$/.test(head);

    let candidates: string[];
    let prefix: string;
    let dirPart = "";
    if (isCommand && !word.includes("/")) {
      prefix = word;
      candidates = Object.keys(COMMANDS)
        .filter((c) => c.startsWith(word))
        .sort()
        .map((c) => c + " ");
    } else {
      const slash = word.lastIndexOf("/");
      dirPart = slash >= 0 ? word.slice(0, slash + 1) : "";
      prefix = slash >= 0 ? word.slice(slash + 1) : word;
      const dir = this.node(this.expandTilde(dirPart === "" ? "." : dirPart));
      if (!dir || dir.kind !== "dir") return { line, candidates: [] };
      candidates = Object.entries(dir.children)
        .filter(([n]) => n.startsWith(prefix) && (prefix.startsWith(".") || !n.startsWith(".")))
        .sort(([a], [b]) => compareNames(a, b))
        .map(([n, node]) => (node.kind === "dir" ? n + "/" : n + " "));
    }
    if (candidates.length === 0) return { line, candidates: [] };
    if (candidates.length === 1) return { line: head + dirPart + candidates[0], candidates: [] };
    let common = candidates[0];
    for (const c of candidates) {
      let i = 0;
      while (i < common.length && i < c.length && common[i] === c[i]) i++;
      common = common.slice(0, i);
    }
    return {
      line: head + dirPart + (common.length > prefix.length ? common : prefix),
      candidates: candidates.map((c) => c.trimEnd()),
    };
  }
}

/* ---------- 字句解析 ---------- */

function tokenize(line: string, env: Record<string, string>): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const expandVar = (s: string, pos: number): [string, number] => {
    const m = /^\$(\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*)|\?)/.exec(s.slice(pos));
    if (!m) return ["$", pos + 1];
    const key = m[2] ?? m[3] ?? "?";
    return [key === "?" ? "0" : (env[key] ?? ""), pos + m[0].length];
  };

  while (i < line.length) {
    const c = line[i];
    if (c === " " || c === "\t") {
      i++;
      continue;
    }
    if (c === "|" || c === ";" || c === "<") {
      tokens.push({ t: "op", v: c });
      i++;
      continue;
    }
    if (c === "&" && line[i + 1] === "&") {
      tokens.push({ t: "op", v: "&&" });
      i += 2;
      continue;
    }
    if (c === ">") {
      if (line[i + 1] === ">") {
        tokens.push({ t: "op", v: ">>" });
        i += 2;
      } else {
        tokens.push({ t: "op", v: ">" });
        i++;
      }
      continue;
    }
    // 単語
    let v = "";
    let quoted = false;
    while (i < line.length && !" \t|;<>".includes(line[i]) && !(line[i] === "&" && line[i + 1] === "&")) {
      const ch = line[i];
      if (ch === "'") {
        const end = line.indexOf("'", i + 1);
        if (end < 0) throw new Error("閉じる ' がありません");
        v += line.slice(i + 1, end);
        quoted = true;
        i = end + 1;
      } else if (ch === '"') {
        let j = i + 1;
        quoted = true;
        while (j < line.length && line[j] !== '"') {
          if (line[j] === "$") {
            const [val, next] = expandVar(line, j);
            v += val;
            j = next;
          } else if (line[j] === "\\" && j + 1 < line.length) {
            v += line[j + 1];
            j += 2;
          } else v += line[j++];
        }
        if (j >= line.length) throw new Error('閉じる " がありません');
        i = j + 1;
      } else if (ch === "\\" && i + 1 < line.length) {
        v += line[i + 1];
        quoted = true;
        i += 2;
      } else if (ch === "$") {
        const [val, next] = expandVar(line, i);
        v += val;
        i = next;
      } else {
        v += ch;
        i++;
      }
    }
    tokens.push({ t: "word", v, glob: !quoted });
  }
  return tokens;
}

function escapeRe(s: string): string {
  return s.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
}

function compareNames(a: string, b: string): number {
  const x = a.replace(/^\./, "").toLowerCase();
  const y = b.replace(/^\./, "").toLowerCase();
  return x < y ? -1 : x > y ? 1 : a < b ? -1 : a > b ? 1 : 0;
}

/* ---------- オプションの読み取り ---------- */

type Opts = { flags: Set<string>; values: Record<string, string>; operands: string[]; bad?: string };

function parseOpts(cmd: string, args: string[], allowed: string, withValue = ""): Opts {
  const flags = new Set<string>();
  const values: Record<string, string> = {};
  const operands: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--") {
      operands.push(...args.slice(i + 1));
      break;
    }
    if (/^-\d+$/.test(a) && withValue.includes("n")) {
      values.n = a.slice(1);
      continue;
    }
    if (a.startsWith("-") && a.length > 1) {
      for (let j = 1; j < a.length; j++) {
        const f = a[j];
        if (withValue.includes(f)) {
          const rest = a.slice(j + 1);
          const val = rest !== "" ? rest : args[++i];
          if (val === undefined) return { flags, values, operands, bad: `${cmd}: option requires an argument -- '${f}'\n` };
          values[f] = val;
          break;
        }
        if (!allowed.includes(f)) return { flags, values, operands, bad: `${cmd}: invalid option -- '${f}'\n` };
        flags.add(f);
      }
      continue;
    }
    operands.push(a);
  }
  return { flags, values, operands };
}

/* ---------- 共通の小物 ---------- */

function lines(text: string): string[] {
  if (text === "") return [];
  const ls = text.split("\n");
  if (ls[ls.length - 1] === "") ls.pop();
  return ls;
}

function joinLines(ls: string[]): string {
  return ls.length ? ls.join("\n") + "\n" : "";
}

function canRead(n: Node): boolean {
  return (n.mode & 0o400) !== 0;
}

function human(bytes: number): string {
  if (bytes < 1024) return String(bytes);
  const k = bytes / 1024;
  if (k < 1024) return (k < 10 ? k.toFixed(1) : Math.round(k).toString()) + "K";
  const m = k / 1024;
  return (m < 10 ? m.toFixed(1) : Math.round(m).toString()) + "M";
}

function lsDate(ms: number): string {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${MONTHS[d.getMonth()]} ${String(d.getDate()).padStart(2, " ")} ${hh}:${mm}`;
}

function colorName(name: string, n: Node): string {
  if (n.kind === "dir") return BLUE + name + RESET;
  if (n.mode & 0o100) return GREEN + name + RESET;
  return name;
}

/** 入力（ファイルか、パイプから来たもの）を集める */
function readInputs(
  cmd: string,
  operands: string[],
  stdin: string | null,
  sh: Shell,
): { items: { name: string | null; text: string }[]; err: string } {
  if (operands.length === 0) return { items: [{ name: null, text: stdin ?? "" }], err: "" };
  const items: { name: string | null; text: string }[] = [];
  let err = "";
  for (const o of operands) {
    const n = sh.node(o);
    if (!n) err += `${cmd}: ${o}: No such file or directory\n`;
    else if (n.kind === "dir") err += `${cmd}: ${o}: Is a directory\n`;
    else if (!canRead(n)) err += `${cmd}: ${o}: Permission denied\n`;
    else items.push({ name: o, text: n.content });
  }
  return { items, err };
}

function headTail(which: "head" | "tail", ctx: Ctx): CmdResult {
  const o = parseOpts(which, ctx.args, which === "tail" ? "f" : "", "n");
  if (o.bad) return { err: o.bad, code: 1 };
  const n = o.values.n === undefined ? 10 : Number(o.values.n.replace(/^\+/, ""));
  if (!Number.isFinite(n)) return { err: `${which}: invalid number of lines: '${o.values.n}'\n`, code: 1 };
  const { items, err } = readInputs(which, o.operands, ctx.stdin, ctx.sh);
  let out = "";
  items.forEach((it, i) => {
    if (items.length > 1) out += (i > 0 ? "\n" : "") + `==> ${it.name} <==\n`;
    const ls = lines(it.text);
    out += joinLines(which === "head" ? ls.slice(0, n) : n === 0 ? [] : ls.slice(-n));
  });
  const mode: Mode = which === "tail" && o.flags.has("f") && items.length > 0 ? { kind: "follow" } : null;
  return { out, err, code: err ? 1 : 0, mode };
}

function listDir(sh: Shell, dir: Node, dirPath: string, opts: Set<string>): { name: string; node: Node }[] {
  if (dir.kind !== "dir") return [];
  const entries = Object.entries(dir.children)
    .filter(([n]) => opts.has("a") || !n.startsWith("."))
    .map(([name, node]) => ({ name, node }));
  entries.sort((a, b) => compareNames(a.name, b.name));
  if (opts.has("a")) {
    const parent = (getNode(sh.root, sh.resolve(dirPath).slice(0, -1)) ?? dir) as Node;
    entries.unshift({ name: "..", node: parent }, { name: ".", node: dir });
    entries.sort((a, b) => (a.name === "." ? -1 : b.name === "." ? 1 : a.name === ".." ? -1 : b.name === ".." ? 1 : 0));
  }
  return entries;
}

function longLine(name: string, n: Node, h: boolean, width: number): string {
  const linksCount = n.kind === "dir" ? 2 + Object.values(n.children).filter((c) => c.kind === "dir").length : 1;
  const size = n.kind === "dir" ? 4096 : sizeOf(n);
  const sizeStr = (h ? human(size) : String(size)).padStart(width, " ");
  return `${modeString(n)} ${linksCount} ${USER} ${USER} ${sizeStr} ${lsDate(n.mtime)} ${colorName(name, n)}`;
}

function formatLong(entries: { name: string; node: Node }[], h: boolean): string[] {
  const sizes = entries.map((e) => (e.node.kind === "dir" ? 4096 : sizeOf(e.node)));
  const width = Math.max(1, ...sizes.map((s) => (h ? human(s) : String(s)).length));
  const total = sizes.reduce((sum, s) => sum + Math.max(4, Math.ceil(s / 4096) * 4), 0);
  return [`total ${total}`, ...entries.map((e) => longLine(e.name, e.node, h, width))];
}

function removeNode(sh: Shell, path: string): void {
  const parts = sh.resolve(path);
  const parent = getNode(sh.root, parts.slice(0, -1)) as DirNode;
  delete parent.children[parts[parts.length - 1]];
}

function isInside(parts: string[], maybeParent: string[]): boolean {
  return maybeParent.length <= parts.length && maybeParent.every((p, i) => parts[i] === p);
}

function findWalk(sh: Shell, node: Node, display: string, out: string[], test: (name: string, n: Node) => boolean, name: string) {
  if (test(name, node)) out.push(display);
  if (node.kind === "dir") {
    for (const [childName, child] of Object.entries(node.children).sort(([a], [b]) => compareNames(a, b))) {
      findWalk(sh, child, display.endsWith("/") ? display + childName : display + "/" + childName, out, test, childName);
    }
  }
}

function globToRe(pattern: string, ignoreCase: boolean): RegExp {
  return new RegExp("^" + pattern.split("*").map((s) => s.split("?").map(escapeRe).join(".")).join(".*") + "$", ignoreCase ? "i" : "");
}

function makeRegex(pattern: string, ignoreCase: boolean): RegExp {
  try {
    return new RegExp(pattern, ignoreCase ? "i" : "");
  } catch {
    return new RegExp(escapeRe(pattern), ignoreCase ? "i" : "");
  }
}

function parseMode(spec: string, current: number): number | null {
  if (/^[0-7]{3,4}$/.test(spec)) return parseInt(spec, 8) & 0o777;
  let mode = current;
  for (const part of spec.split(",")) {
    const m = /^([ugoa]*)([+\-=])([rwx]*)$/.exec(part);
    if (!m) return null;
    const who = m[1] === "" || m[1].includes("a") ? "ugo" : m[1];
    let bits = 0;
    for (const p of m[3]) bits |= p === "r" ? 4 : p === "w" ? 2 : 1;
    for (const w of who) {
      const shift = w === "u" ? 6 : w === "g" ? 3 : 0;
      const mask = bits << shift;
      if (m[2] === "+") mode |= mask;
      else if (m[2] === "-") mode &= ~mask;
      else mode = (mode & ~(7 << shift)) | mask;
    }
  }
  return mode;
}

function copyInto(sh: Shell, src: Node, destPath: string): string | null {
  const parts = sh.resolve(destPath);
  const parent = getNode(sh.root, parts.slice(0, -1));
  if (!parent || parent.kind !== "dir") return "No such file or directory";
  const copy = cloneNode(src);
  copy.mtime = Date.now();
  parent.children[parts[parts.length - 1]] = copy;
  return null;
}

/* ---------- コマンド ---------- */

export const COMMANDS: Record<string, Cmd> = {
  pwd: ({ sh }) => ({ out: sh.pwd() + "\n" }),

  cd: ({ args, sh }) => {
    const target = args[0] === undefined ? sh.env.HOME : args[0] === "-" ? sh.env.OLDPWD ?? sh.pwd() : args[0];
    if (args.length > 1) return { err: "bash: cd: too many arguments\n", code: 1 };
    const n = sh.node(target);
    if (!n) return { err: `bash: cd: ${target}: No such file or directory\n`, code: 1 };
    if (n.kind !== "dir") return { err: `bash: cd: ${target}: Not a directory\n`, code: 1 };
    if (!(n.mode & 0o100)) return { err: `bash: cd: ${target}: Permission denied\n`, code: 1 };
    sh.env.OLDPWD = sh.pwd();
    sh.cwd = sh.resolve(target);
    sh.env.PWD = sh.pwd();
    return {};
  },

  ls: ({ args, sh }) => {
    const o = parseOpts("ls", args, "lah1");
    if (o.bad) return { err: o.bad + "Try 'ls --help' for more information.\n", code: 2 };
    const targets = o.operands.length ? o.operands : ["."];
    const files: { name: string; node: Node }[] = [];
    const dirs: { name: string; node: Node }[] = [];
    let err = "";
    for (const t of targets) {
      const n = sh.node(t);
      if (!n) err += `ls: cannot access '${t}': No such file or directory\n`;
      else if (n.kind === "dir") dirs.push({ name: t, node: n });
      else files.push({ name: t, node: n });
    }
    const long = o.flags.has("l");
    const h = o.flags.has("h");
    const blocks: string[] = [];
    if (files.length) blocks.push(joinLines(long ? formatLong(files, h).slice(1) : [files.map((f) => colorName(f.name, f.node)).join("  ")]));
    const many = targets.length > 1;
    for (const d of dirs) {
      if (!canRead(d.node)) {
        err += `ls: cannot open directory '${d.name}': Permission denied\n`;
        continue;
      }
      const entries = listDir(sh, d.node, d.name, o.flags);
      let text = many ? `${d.name}:\n` : "";
      if (long) text += joinLines(formatLong(entries, h));
      else if (entries.length) text += (o.flags.has("1") ? entries.map((e) => colorName(e.name, e.node)).join("\n") : entries.map((e) => colorName(e.name, e.node)).join("  ")) + "\n";
      blocks.push(text);
    }
    return { out: blocks.filter((b) => b !== "").join("\n"), err, code: err ? 2 : 0 };
  },

  cat: ({ args, stdin, sh }) => {
    const o = parseOpts("cat", args, "n");
    if (o.bad) return { err: o.bad, code: 1 };
    const { items, err } = readInputs("cat", o.operands, stdin, sh);
    let text = items.map((i) => i.text).join("");
    if (o.flags.has("n")) text = joinLines(lines(text).map((l, i) => `${String(i + 1).padStart(6, " ")}\t${l}`));
    return { out: text, err, code: err ? 1 : 0 };
  },

  head: (ctx) => headTail("head", ctx),
  tail: (ctx) => headTail("tail", ctx),

  less: ({ args, stdin, sh }) => {
    const { items, err } = readInputs("less", args.filter((a) => !a.startsWith("-")), stdin, sh);
    if (err) return { err, code: 1 };
    if (args.length === 0 && stdin === null) return { err: "Missing filename (\"less --help\" for help)\n", code: 1 };
    return { out: items.map((i) => i.text).join(""), mode: { kind: "less" } };
  },

  vim: ({ args, sh }) => {
    const file = args[0] ?? "";
    const n = file ? sh.node(file) : undefined;
    return { out: n?.kind === "file" ? n.content : "", mode: { kind: "vim", file } };
  },

  mkdir: ({ args, sh }) => {
    const o = parseOpts("mkdir", args, "p");
    if (o.bad) return { err: o.bad, code: 1 };
    if (o.operands.length === 0) return { err: "mkdir: missing operand\n", code: 1 };
    let err = "";
    for (const t of o.operands) {
      const parts = sh.resolve(t);
      if (o.flags.has("p")) {
        let dir = sh.root;
        let ok = true;
        for (const p of parts) {
          const next: Node | undefined = dir.children[p];
          if (!next) {
            const d: DirNode = { kind: "dir", children: {}, mode: 0o755, mtime: Date.now() };
            dir.children[p] = d;
            dir = d;
          } else if (next.kind === "dir") dir = next;
          else {
            err += `mkdir: cannot create directory '${t}': Not a directory\n`;
            ok = false;
            break;
          }
        }
        if (!ok) continue;
      } else {
        const parent = getNode(sh.root, parts.slice(0, -1));
        const name = parts[parts.length - 1];
        if (!parent || parent.kind !== "dir") err += `mkdir: cannot create directory '${t}': No such file or directory\n`;
        else if (parent.children[name]) err += `mkdir: cannot create directory '${t}': File exists\n`;
        else parent.children[name] = { kind: "dir", children: {}, mode: 0o755, mtime: Date.now() };
      }
    }
    return { err, code: err ? 1 : 0 };
  },

  touch: ({ args, sh }) => {
    if (args.length === 0) return { err: "touch: missing file operand\n", code: 1 };
    let err = "";
    for (const t of args) {
      const n = sh.node(t);
      if (n) n.mtime = Date.now();
      else {
        const w = sh.writeFile(t, "", false);
        if (w) err += `touch: cannot touch '${t}': No such file or directory\n`;
      }
    }
    return { err, code: err ? 1 : 0 };
  },

  rm: ({ args, sh }) => {
    const o = parseOpts("rm", args, "rRfiv");
    if (o.bad) return { err: o.bad, code: 1 };
    if (o.operands.length === 0) return { err: "rm: missing operand\n", code: 1 };
    const recursive = o.flags.has("r") || o.flags.has("R");
    let err = "";
    let out = "";
    for (const t of o.operands) {
      const parts = sh.resolve(t);
      if (parts.length === 0) {
        err += "rm: it is dangerous to operate recursively on '/'\nrm: use --no-preserve-root to override this failsafe\n";
        continue;
      }
      if (isInside(sh.cwd, parts) && recursive) {
        err += `rm: refusing to remove '.' or '..' directory: skipping '${t}'\n`;
        continue;
      }
      const n = sh.node(t);
      if (!n) {
        if (!o.flags.has("f")) err += `rm: cannot remove '${t}': No such file or directory\n`;
        continue;
      }
      if (n.kind === "dir" && !recursive) {
        err += `rm: cannot remove '${t}': Is a directory\n`;
        continue;
      }
      removeNode(sh, t);
      if (o.flags.has("v")) out += `removed '${t}'\n`;
    }
    return { out, err, code: err ? 1 : 0 };
  },

  rmdir: ({ args, sh }) => {
    if (args.length === 0) return { err: "rmdir: missing operand\n", code: 1 };
    let err = "";
    for (const t of args) {
      const n = sh.node(t);
      if (!n) err += `rmdir: failed to remove '${t}': No such file or directory\n`;
      else if (n.kind !== "dir") err += `rmdir: failed to remove '${t}': Not a directory\n`;
      else if (Object.keys(n.children).length) err += `rmdir: failed to remove '${t}': Directory not empty\n`;
      else removeNode(sh, t);
    }
    return { err, code: err ? 1 : 0 };
  },

  cp: ({ args, sh }) => {
    const o = parseOpts("cp", args, "rRiv");
    if (o.bad) return { err: o.bad, code: 1 };
    if (o.operands.length < 2) return { err: o.operands.length ? `cp: missing destination file operand after '${o.operands[0]}'\n` : "cp: missing file operand\n", code: 1 };
    const recursive = o.flags.has("r") || o.flags.has("R");
    const dest = o.operands[o.operands.length - 1];
    const sources = o.operands.slice(0, -1);
    const destNode = sh.node(dest);
    if (sources.length > 1 && destNode?.kind !== "dir") return { err: `cp: target '${dest}' is not a directory\n`, code: 1 };
    let err = "";
    for (const s of sources) {
      const n = sh.node(s);
      if (!n) {
        err += `cp: cannot stat '${s}': No such file or directory\n`;
        continue;
      }
      if (n.kind === "dir" && !recursive) {
        err += `cp: -r not specified; omitting directory '${s}'\n`;
        continue;
      }
      const baseName = splitPath(s).pop() ?? s;
      const target = destNode?.kind === "dir" ? dest.replace(/\/$/, "") + "/" + baseName : dest;
      if (n.kind === "dir" && isInside(sh.resolve(target), sh.resolve(s))) {
        err += `cp: cannot copy a directory, '${s}', into itself, '${target}'\n`;
        continue;
      }
      const e = copyInto(sh, n, target);
      if (e) err += `cp: cannot create regular file '${target}': ${e}\n`;
    }
    return { err, code: err ? 1 : 0 };
  },

  mv: ({ args, sh }) => {
    const o = parseOpts("mv", args, "iv");
    if (o.bad) return { err: o.bad, code: 1 };
    if (o.operands.length < 2) return { err: o.operands.length ? `mv: missing destination file operand after '${o.operands[0]}'\n` : "mv: missing file operand\n", code: 1 };
    const dest = o.operands[o.operands.length - 1];
    const sources = o.operands.slice(0, -1);
    const destNode = sh.node(dest);
    if (sources.length > 1 && destNode?.kind !== "dir") return { err: `mv: target '${dest}' is not a directory\n`, code: 1 };
    let err = "";
    for (const s of sources) {
      const n = sh.node(s);
      if (!n) {
        err += `mv: cannot stat '${s}': No such file or directory\n`;
        continue;
      }
      const baseName = splitPath(s).pop() ?? s;
      const target = destNode?.kind === "dir" ? dest.replace(/\/$/, "") + "/" + baseName : dest;
      if (sh.resolve(target).join("/") === sh.resolve(s).join("/")) continue;
      if (n.kind === "dir" && isInside(sh.resolve(target), sh.resolve(s))) {
        err += `mv: cannot move '${s}' to a subdirectory of itself, '${target}'\n`;
        continue;
      }
      const e = copyInto(sh, n, target);
      if (e) {
        err += `mv: cannot move '${s}' to '${target}': ${e}\n`;
        continue;
      }
      const moved = sh.node(target);
      if (moved) moved.mtime = n.mtime;
      removeNode(sh, s);
    }
    return { err, code: err ? 1 : 0 };
  },

  echo: ({ args }) => {
    if (args[0] === "-n") return { out: args.slice(1).join(" ") };
    return { out: args.join(" ") + "\n" };
  },

  grep: ({ args, stdin, sh }) => {
    const o = parseOpts("grep", args, "invrRcl");
    if (o.bad) return { err: o.bad + "Usage: grep [OPTION]... PATTERNS [FILE]...\n", code: 2 };
    const [pattern, ...files] = o.operands;
    if (pattern === undefined) return { err: "Usage: grep [OPTION]... PATTERNS [FILE]...\n", code: 2 };
    const re = makeRegex(pattern, o.flags.has("i"));
    const recursive = o.flags.has("r") || o.flags.has("R");
    let err = "";
    const items: { name: string | null; text: string }[] = [];
    const targets = recursive && files.length === 0 ? ["."] : files;
    if (targets.length === 0) items.push({ name: null, text: stdin ?? "" });
    for (const f of targets) {
      const n = sh.node(f);
      if (!n) err += `grep: ${f}: No such file or directory\n`;
      else if (n.kind === "dir") {
        if (!recursive) err += `grep: ${f}: Is a directory\n`;
        else {
          const found: string[] = [];
          findWalk(sh, n, f === "." ? "" : f.replace(/\/$/, ""), found, (_, x) => x.kind === "file", "");
          for (const p of found) {
            const path = f === "." ? p.replace(/^\//, "") : p;
            const fn = sh.node(path);
            if (fn?.kind === "file") items.push({ name: path, text: fn.content });
          }
        }
      } else if (!canRead(n)) err += `grep: ${f}: Permission denied\n`;
      else items.push({ name: f, text: n.content });
    }
    const showName = items.length > 1 || recursive;
    const out: string[] = [];
    let matchedAny = false;
    for (const it of items) {
      const matched = lines(it.text)
        .map((l, i) => ({ l, i }))
        .filter(({ l }) => re.test(l) !== o.flags.has("v"));
      if (matched.length) matchedAny = true;
      if (o.flags.has("l")) {
        if (matched.length && it.name) out.push(it.name);
        continue;
      }
      if (o.flags.has("c")) {
        out.push((showName && it.name ? `${it.name}:` : "") + matched.length);
        continue;
      }
      for (const { l, i } of matched) {
        out.push((showName && it.name ? `${it.name}:` : "") + (o.flags.has("n") ? `${i + 1}:` : "") + l);
      }
    }
    return { out: joinLines(out), err, code: err ? 2 : matchedAny ? 0 : 1 };
  },

  find: ({ args, sh }) => {
    const paths: string[] = [];
    let i = 0;
    while (i < args.length && !args[i].startsWith("-")) paths.push(args[i++]);
    const tests: ((name: string, n: Node) => boolean)[] = [];
    while (i < args.length) {
      const a = args[i];
      const v = args[i + 1];
      if ((a === "-name" || a === "-iname") && v !== undefined) {
        const re = globToRe(v, a === "-iname");
        tests.push((name) => re.test(name));
        i += 2;
      } else if (a === "-type" && (v === "f" || v === "d")) {
        tests.push((_, n) => (v === "f" ? n.kind === "file" : n.kind === "dir"));
        i += 2;
      } else if (a === "-name" || a === "-iname" || a === "-type") {
        return { err: `find: missing argument to \`${a}'\n`, code: 1 };
      } else {
        return { err: `find: unknown predicate \`${a}'\n`, code: 1 };
      }
    }
    if (paths.length === 0) paths.push(".");
    const out: string[] = [];
    let err = "";
    for (const p of paths) {
      const n = sh.node(p);
      if (!n) {
        err += `find: '${p}': No such file or directory\n`;
        continue;
      }
      const rootName = sh.resolve(p).pop() ?? "/";
      findWalk(sh, n, p, out, (name, node) => tests.every((t) => t(name, node)), p === "." ? "." : rootName);
    }
    return { out: joinLines(out), err, code: err ? 1 : 0 };
  },

  wc: ({ args, stdin, sh }) => {
    const o = parseOpts("wc", args, "lwc");
    if (o.bad) return { err: o.bad, code: 1 };
    const { items, err } = readInputs("wc", o.operands, stdin, sh);
    const pick = o.flags.size ? ["l", "w", "c"].filter((f) => o.flags.has(f)) : ["l", "w", "c"];
    const count = (text: string) => ({
      l: (text.match(/\n/g) ?? []).length,
      w: text.split(/\s+/).filter(Boolean).length,
      c: new TextEncoder().encode(text).length,
    });
    const rows = items.map((it) => ({ name: it.name, n: count(it.text) }));
    if (rows.length > 1) {
      rows.push({
        name: "total",
        n: rows.reduce((a, r) => ({ l: a.l + r.n.l, w: a.w + r.n.w, c: a.c + r.n.c }), { l: 0, w: 0, c: 0 }),
      });
    }
    const out = rows.map((r) => [...pick.map((f) => String(r.n[f as "l" | "w" | "c"])), ...(r.name ? [r.name] : [])].join(" "));
    return { out: joinLines(out), err, code: err ? 1 : 0 };
  },

  sort: ({ args, stdin, sh }) => {
    const o = parseOpts("sort", args, "rnu");
    if (o.bad) return { err: o.bad, code: 2 };
    const { items, err } = readInputs("sort", o.operands, stdin, sh);
    let ls = items.flatMap((i) => lines(i.text));
    if (o.flags.has("n")) ls.sort((a, b) => (parseFloat(a) || 0) - (parseFloat(b) || 0) || (a < b ? -1 : a > b ? 1 : 0));
    else ls.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    if (o.flags.has("r")) ls.reverse();
    if (o.flags.has("u")) ls = ls.filter((l, i) => i === 0 || l !== ls[i - 1]);
    return { out: joinLines(ls), err, code: err ? 2 : 0 };
  },

  uniq: ({ args, stdin, sh }) => {
    const o = parseOpts("uniq", args, "c");
    if (o.bad) return { err: o.bad, code: 1 };
    const { items, err } = readInputs("uniq", o.operands.slice(0, 1), stdin, sh);
    const ls = items.flatMap((i) => lines(i.text));
    const groups: { l: string; n: number }[] = [];
    for (const l of ls) {
      const last = groups[groups.length - 1];
      if (last && last.l === l) last.n++;
      else groups.push({ l, n: 1 });
    }
    const out = groups.map((g) => (o.flags.has("c") ? `${String(g.n).padStart(7, " ")} ${g.l}` : g.l));
    return { out: joinLines(out), err, code: err ? 1 : 0 };
  },

  chmod: ({ args, sh }) => {
    const [spec, ...files] = args;
    if (!spec) return { err: "chmod: missing operand\n", code: 1 };
    if (files.length === 0) return { err: `chmod: missing operand after '${spec}'\n`, code: 1 };
    let err = "";
    for (const f of files) {
      const n = sh.node(f);
      if (!n) {
        err += `chmod: cannot access '${f}': No such file or directory\n`;
        continue;
      }
      const m = parseMode(spec, n.mode);
      if (m === null) return { err: `chmod: invalid mode: '${spec}'\n`, code: 1 };
      n.mode = m;
    }
    return { err, code: err ? 1 : 0 };
  },

  clear: () => ({ clear: true }),

  history: ({ sh }) => ({
    out: joinLines(sh.history.map((h, i) => `${String(i + 1).padStart(5, " ")}  ${h}`)),
  }),

  man: ({ args }) => {
    const name = args[0];
    if (!name) return { err: "What manual page do you want?\n", code: 1 };
    const h = COMMAND_HELP[name];
    if (!h) return { err: `No manual entry for ${name}\n`, code: 16 };
    return { out: h.help + "\n", mode: { kind: "less" } };
  },

  which: ({ args }) => {
    const builtins = new Set(["cd", "history", "export", "exit", "pwd", "echo"]);
    const out = args.filter((a) => COMMANDS[a] && !builtins.has(a)).map((a) => `/usr/bin/${a}`);
    return { out: joinLines(out), code: out.length === args.length ? 0 : 1 };
  },

  whoami: () => ({ out: USER + "\n" }),
  hostname: () => ({ out: HOST + "\n" }),

  export: ({ args, sh }) => {
    if (args.length === 0) return { out: joinLines(Object.entries(sh.env).map(([k, v]) => `declare -x ${k}="${v}"`)) };
    for (const a of args) {
      const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(a);
      if (m) sh.env[m[1]] = m[2];
    }
    return {};
  },

  env: ({ sh }) => ({ out: joinLines(Object.entries(sh.env).map(([k, v]) => `${k}=${v}`)) }),

  du: ({ args, sh }) => {
    const o = parseOpts("du", args, "sh");
    if (o.bad) return { err: o.bad, code: 1 };
    const targets = o.operands.length ? o.operands : ["."];
    const fmt = (bytes: number) => (o.flags.has("h") ? (bytes === 0 ? "0" : human(Math.max(4096, Math.ceil(bytes / 4096) * 4096))) : String(Math.max(4, Math.ceil(bytes / 4096) * 4)));
    const out: string[] = [];
    let err = "";
    for (const t of targets) {
      const n = sh.node(t);
      if (!n) {
        err += `du: cannot access '${t}': No such file or directory\n`;
        continue;
      }
      if (!o.flags.has("s") && n.kind === "dir") {
        const walk = (node: Node, path: string) => {
          if (node.kind !== "dir") return;
          for (const [name, child] of Object.entries(node.children).sort(([a], [b]) => compareNames(a, b))) {
            walk(child, path.replace(/\/$/, "") + "/" + name);
          }
          out.push(`${fmt(sizeOf(node))}\t${path}`);
        };
        walk(n, t);
      } else out.push(`${fmt(sizeOf(n))}\t${t}`);
    }
    return { out: joinLines(out), err, code: err ? 1 : 0 };
  },

  df: ({ args }) => {
    const h = args.some((a) => a.startsWith("-") && a.includes("h"));
    const rows = h
      ? [
          "Filesystem      Size  Used Avail Use% Mounted on",
          "/dev/sda1        40G   31G  7.2G  82% /",
          "tmpfs           988M     0  988M   0% /dev/shm",
        ]
      : [
          "Filesystem     1K-blocks     Used Available Use% Mounted on",
          "/dev/sda1       41152832 32505856   7549928  82% /",
          "tmpfs            1011500        0   1011500   0% /dev/shm",
        ];
    return { out: joinLines(rows) };
  },

  ps: ({ args, sh }) => {
    const full = args.some((a) => /a|e/.test(a));
    if (!full) {
      const mine = sh.procs.filter((p) => p.user === USER);
      return { out: joinLines(["    PID TTY          TIME CMD", ...mine.map((p) => `${String(p.pid).padStart(7, " ")} pts/0    00:00:00 ${p.cmd.split(" ")[0]}`)]) };
    }
    const rows = [
      "USER         PID %CPU %MEM COMMAND",
      ...sh.procs.map((p) => `${p.user.padEnd(10, " ")} ${String(p.pid).padStart(5, " ")} ${p.cpu.padStart(4, " ")} ${p.mem.padStart(4, " ")} ${p.cmd}`),
      `${USER.padEnd(10, " ")} ${"1402".padStart(5, " ")}  0.0  0.0 ps ${args.join(" ")}`.trimEnd(),
    ];
    return { out: joinLines(rows) };
  },

  kill: ({ args, sh }) => {
    const ids = args.filter((a) => !a.startsWith("-"));
    if (ids.length === 0) return { err: "kill: usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... or kill -l [sigspec]\n", code: 2 };
    let err = "";
    for (const id of ids) {
      const pid = Number(id);
      const p = sh.procs.find((x) => x.pid === pid);
      if (!p) err += `bash: kill: (${id}) - No such process\n`;
      else if (p.user !== USER) err += `bash: kill: (${id}) - Operation not permitted\n`;
      else sh.procs = sh.procs.filter((x) => x.pid !== pid);
    }
    return { err, code: err ? 1 : 0 };
  },

  sudo: () => ({ err: "sudo: 練習画面では使えません\n", code: 1 }),
  exit: () => ({ out: "（練習画面なので閉じません）\n" }),
};

COMMANDS.vi = COMMANDS.vim;
COMMANDS.more = COMMANDS.less;
