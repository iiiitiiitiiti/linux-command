import { useRef, useState } from "react";
import { describeAction, replayTo, resetMarks } from "../data/drive";
import type { Lesson } from "../data/lessons";
import type { Snapshot } from "../shell/shell";
import { Terminal, type TermEvent } from "../shell/terminal";
import { Inline, Rich } from "./Rich";
import { TerminalView } from "./TerminalView";

type Props = {
  lesson: Lesson;
  index: number;
  startStep: number;
  hasNext: boolean;
  onPass: (step: number) => void;
  onBack: () => void;
  onNextLesson: () => void;
};

export function LessonView({ lesson, index, startStep, hasNext, onPass, onBack, onNextLesson }: Props) {
  const termRef = useRef<Terminal | null>(null);
  const snapRef = useRef<Snapshot | null>(null);
  if (!termRef.current) {
    const t = new Terminal(lesson.setup());
    replayTo(t, lesson, startStep);
    termRef.current = t;
    snapRef.current = t.sh.snapshot();
  }
  const term = termRef.current;

  const [step, setStep] = useState(startStep);
  const [passed, setPassed] = useState(false);
  const [misses, setMisses] = useState(0);
  const [hint, setHint] = useState(false);
  const [answer, setAnswer] = useState(false);
  const [finished, setFinished] = useState(false);
  const [prefill, setPrefill] = useState<{ text: string; nonce: number }>();
  const [, setTick] = useState(0);

  const s = lesson.steps[step];
  const total = lesson.steps.length;

  const onEvent = (ev: TermEvent) => {
    if (passed || !s.check) return;
    if (s.check({ sh: term.sh, result: ev.result, line: ev.line })) {
      setPassed(true);
      onPass(step);
    } else if (ev.result && !term.mode) setMisses((m) => m + 1);
  };

  const goNext = () => {
    if (!s.check) onPass(step);
    if (step + 1 >= total) {
      setFinished(true);
      return;
    }
    setStep(step + 1);
    setPassed(false);
    setMisses(0);
    setHint(false);
    setAnswer(false);
    resetMarks(term);
    snapRef.current = term.sh.snapshot();
  };

  const redo = () => {
    if (snapRef.current) term.sh.restore(snapRef.current);
    term.mode = null;
    resetMarks(term);
    term.note("（このステップの最初の状態に戻しました）");
    setPassed(false);
    setMisses(0);
    setTick((t) => t + 1);
  };

  const single = s.answer.length === 1 && !/^(TAB:|UP$|CTRLC$)/.test(s.answer[0]) ? s.answer[0] : null;

  const taskBar = finished ? null : (
    <div className={passed ? "task task-ok" : "task"}>
      {passed || !s.check ? (
        <>
          <span className="task-text">{passed ? "✓ できました" : "読んだら次へ"}</span>
          <button className="btn primary small" type="button" onClick={goNext}>
            {step + 1 >= total ? "レッスンを終える" : "次へ"}
          </button>
        </>
      ) : (
        <>
          <span className="task-text">
            <span className="task-no">
              {step + 1}/{total}
            </span>
            <Inline text={s.task} />
          </span>
          <button className="btn small" type="button" aria-expanded={hint} onClick={() => setHint(!hint)}>
            ヒント
          </button>
        </>
      )}
    </div>
  );

  return (
    <div className="lesson">
      <div className="lesson-head">
        <button className="btn ghost small back" type="button" onClick={onBack}>
          ← 一覧
        </button>
        <h1>
          <span className="muted">{index + 1}.</span> {lesson.title}
        </h1>
        <div className="steps" aria-label={`ステップ ${step + 1}/${total}`}>
          {lesson.steps.map((_, i) => (
            <span key={i} className={i < step || (i === step && (passed || finished)) ? "dot done" : i === step ? "dot now" : "dot"} />
          ))}
        </div>
      </div>

      {finished ? (
        <section className="explain done-card">
          <p className="done-title">レッスン完了</p>
          <p>{lesson.goal}。ここまでできるようになりました。</p>
          <div className="row">
            {hasNext && (
              <button className="btn primary" type="button" onClick={onNextLesson}>
                次のレッスンへ
              </button>
            )}
            <button className="btn" type="button" onClick={onBack}>
              一覧へ
            </button>
          </div>
        </section>
      ) : (
        <section className="explain">
          <Rich text={s.body} />
          {(hint || misses >= 2) && s.check && !passed && (
            <div className="hint">
              {misses >= 2 && !hint && <p className="muted small">お題とちがう結果のようです。ヒントを見てもかまいません。</p>}
              {hint && (
                <>
                  <p>
                    <Inline text={s.hint} />
                  </p>
                  {answer ? (
                    <div className="answer">
                      {s.answer.map((a, i) => (
                        <code key={i}>{describeAction(a)}</code>
                      ))}
                      {single && (
                        <button className="btn small" type="button" onClick={() => setPrefill({ text: single, nonce: Date.now() })}>
                          入力欄に入れる
                        </button>
                      )}
                    </div>
                  ) : (
                    <button className="btn ghost small" type="button" onClick={() => setAnswer(true)}>
                      答えを見る
                    </button>
                  )}
                </>
              )}
              {misses >= 2 && !hint && (
                <button className="btn small" type="button" onClick={() => setHint(true)}>
                  ヒントを見る
                </button>
              )}
            </div>
          )}
          {s.check && (
            <button className="btn ghost small redo" type="button" onClick={redo}>
              このステップをやり直す
            </button>
          )}
        </section>
      )}

      <TerminalView term={term} prefill={prefill} onEvent={onEvent} above={taskBar} />
    </div>
  );
}
