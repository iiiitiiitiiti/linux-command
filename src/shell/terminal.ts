import { normalizeInput } from "./normalize";
import { Shell, type Mode, type RunResult } from "./shell";

export type Line = { kind: "cmd" | "out" | "err" | "note"; text: string };

/** 何が起きたか。レッスンの判定はこれを受けて行う */
export type TermEvent = { result: RunResult | null; line: string };

const MAX_LINES = 400;

const ERROR_NOTES: [RegExp, string][] = [
  [/command not found/, "そのコマンドはありません。綴りを確かめるか、早見表を見てください"],
  [/No such file or directory/, "その名前のファイルやフォルダが見つかりません。名前と今いる場所（pwd）を確かめましょう"],
  [/Permission denied/, "権限（許可）がありません。ls -l で r・w・x を確かめましょう"],
  [/Is a directory/, "それはフォルダです"],
  [/Not a directory/, "それはフォルダではなくファイルです"],
  [/File exists/, "同じ名前がすでにあります"],
  [/Directory not empty/, "フォルダの中身が空ではありません。中身ごと消すなら rm -r"],
  [/-r not specified/, "フォルダを写すときは -r を付けます"],
  [/missing (file )?operand|missing destination/, "何に対して行うか（ファイル名など）が足りません"],
  [/invalid option|unknown predicate/, "そのオプション（- で始まる部分）は使えません。--help で確かめましょう"],
  [/syntax error/, "記号の並びがおかしいようです"],
  [/練習画面では使えません/, "本物のサーバーでは、管理者の権限で実行するときに使います（レッスン11）"],
];

export class Terminal {
  sh: Shell;
  lines: Line[] = [];
  mode: Mode = null;
  private histPos: number | null = null;
  private draft = "";

  constructor(sh: Shell) {
    this.sh = sh;
  }

  private push(kind: Line["kind"], text: string) {
    if (text === "") return;
    for (const t of text.replace(/\n$/, "").split("\n")) this.lines.push({ kind, text: t });
    if (this.lines.length > MAX_LINES) this.lines.splice(0, this.lines.length - MAX_LINES);
  }

  note(text: string) {
    this.push("note", text);
  }

  promptText(): string {
    if (this.mode?.kind === "less") return ":";
    if (this.mode?.kind === "vim") return "vim";
    if (this.mode?.kind === "follow") return "";
    return this.sh.prompt();
  }

  /** Enter。null を返したら何も起きていない */
  submit(raw: string): TermEvent | null {
    const line = normalizeInput(raw);
    this.histPos = null;

    if (this.mode?.kind === "less") {
      if (line.trim() === "q") {
        this.mode = null;
        this.sh.marks.lessQuit = true;
        this.push("note", "（閉じました）");
        return { result: null, line };
      }
      this.push("note", "q を打つと閉じます");
      return null;
    }
    if (this.mode?.kind === "vim") {
      const t = line.trim();
      if (t === ":q!" || t === ":q" || t === ":wq" || t === ":x") {
        this.mode = null;
        this.sh.marks.vimQuit = true;
        this.push("cmd", t);
        this.push("note", t === ":q!" ? "（保存せずに vim を抜けました）" : "（vim を抜けました）");
        return { result: null, line: t };
      }
      this.push("note", "抜けるには : q ! の3文字を打って実行します（本物ではその前に Esc を押します）");
      return null;
    }
    if (this.mode?.kind === "follow") return null;

    this.push("cmd", `${this.sh.prompt()} ${line}`);
    if (line.trim() === "") return null;
    const result = this.sh.run(line);
    if (result.clear) this.lines = [];
    this.push("out", result.out);
    this.push("err", result.err);
    const note = ERROR_NOTES.find(([re]) => re.test(result.err));
    if (note) this.push("note", "→ " + note[1]);
    if (result.mode) {
      this.mode = result.mode;
      if (result.mode.kind === "less") this.push("note", "（END）q を打つと閉じます");
      if (result.mode.kind === "follow") this.push("note", "新しい行を待っています… 止めるには Ctrl+C");
      if (result.mode.kind === "vim") {
        this.push("out", "~\n~");
        this.push("note", `"${result.mode.file || "[無題]"}" を vim で開きました。抜けるには :q!`);
      }
    }
    return { result, line };
  }

  tab(input: string): string {
    if (this.mode) return input;
    this.sh.marks.tab = true;
    const r = this.sh.complete(normalizeInput(input));
    if (r.candidates.length > 1) {
      this.push("cmd", `${this.sh.prompt()} ${input}`);
      this.push("out", r.candidates.join("  "));
    }
    return r.line;
  }

  /** ↑ と ↓。履歴をたどる */
  historyMove(input: string, dir: -1 | 1): string {
    const h = this.sh.history;
    if (h.length === 0 || this.mode) return input;
    if (this.histPos === null) {
      if (dir === 1) return input;
      this.draft = input;
      this.histPos = h.length;
    }
    this.histPos = Math.min(h.length, Math.max(0, this.histPos + dir));
    if (dir === -1) this.sh.marks.historyUp = true;
    if (this.histPos === h.length) {
      this.histPos = null;
      return this.draft;
    }
    return h[this.histPos];
  }

  /** Ctrl+C。動いているものを止めるか、打ちかけを捨てる */
  ctrlC(input: string): TermEvent | null {
    this.histPos = null;
    if (this.mode?.kind === "follow") {
      this.mode = null;
      this.sh.marks.ctrlC = true;
      this.push("cmd", "^C");
      return { result: null, line: "^C" };
    }
    if (this.mode) return null;
    this.sh.marks.ctrlC = true;
    this.push("cmd", `${this.sh.prompt()} ${input}^C`);
    return { result: null, line: "^C" };
  }

  reset(sh: Shell) {
    this.sh = sh;
    this.lines = [];
    this.mode = null;
    this.histPos = null;
  }
}
