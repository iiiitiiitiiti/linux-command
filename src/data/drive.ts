import type { Terminal, TermEvent } from "../shell/terminal";
import type { Action, Lesson } from "./lessons";

export function resetMarks(t: Terminal): void {
  t.sh.marks = { tab: false, historyUp: false, ctrlC: false, lessQuit: false, vimQuit: false };
}

/** 模範解答の1手を打つ */
export function act(t: Terminal, a: Action): TermEvent | null {
  if (a.startsWith("TAB:")) return t.submit(t.tab(a.slice(4)));
  if (a === "UP") return t.submit(t.historyMove("", -1));
  if (a === "CTRLC") return t.ctrlC("");
  return t.submit(a);
}

/** 手を順に打ち、どこかで合格したら true */
export function tryStep(t: Terminal, lesson: Lesson, i: number, actions: Action[]): boolean {
  const step = lesson.steps[i];
  resetMarks(t);
  let passed = false;
  for (const a of actions) {
    const ev = act(t, a);
    if (ev && step.check?.({ sh: t.sh, result: ev.result, line: ev.line })) passed = true;
  }
  return passed;
}

/** 途中から始めるとき、前のステップを模範解答で済ませた状態にする */
export function replayTo(t: Terminal, lesson: Lesson, step: number): void {
  for (let k = 0; k < step; k++) tryStep(t, lesson, k, lesson.steps[k].answer);
  t.sh.history = [];
  t.lines = [];
  resetMarks(t);
}

/** 答えを人の言葉で */
export function describeAction(a: Action): string {
  if (a.startsWith("TAB:")) return `「${a.slice(4)}」まで打って Tab → 実行`;
  if (a === "UP") return "↑ を押して → 実行";
  if (a === "CTRLC") return "Ctrl+C を押す";
  return a;
}
