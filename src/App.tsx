import { useRef, useState } from "react";
import { CHEATSHEET } from "./data/commands";
import { baseShell, LESSONS } from "./data/lessons";
import { useProgress, type Progress } from "./progress";
import { Terminal } from "./shell/terminal";
import { LessonView } from "./components/LessonView";
import { TerminalView } from "./components/TerminalView";

type Tab = "lessons" | "free" | "sheet";

function firstOpenStep(progress: Progress, lessonIdx: number): number {
  const l = LESSONS[lessonIdx];
  const done = progress[l.id] ?? [];
  const i = l.steps.findIndex((_, k) => !done.includes(k));
  return i < 0 ? 0 : i;
}

export function App() {
  const { progress, markDone, resetAll } = useProgress();
  const [tab, setTab] = useState<Tab>("lessons");
  const [open, setOpen] = useState<{ idx: number; key: number } | null>(null);
  const [prefill, setPrefill] = useState<{ text: string; nonce: number }>();
  const freeRef = useRef<Terminal | null>(null);
  const [freeKey, setFreeKey] = useState(0);
  if (!freeRef.current) {
    freeRef.current = new Terminal(baseShell());
    freeRef.current.note("自由に打って試せます。何を消しても「元に戻す」で最初に戻ります。");
  }

  const totalSteps = LESSONS.reduce((n, l) => n + l.steps.length, 0);
  const doneSteps = LESSONS.reduce((n, l) => n + (progress[l.id]?.length ?? 0), 0);

  const tryIt = (cmd: string) => {
    setTab("free");
    setPrefill({ text: cmd, nonce: Date.now() });
  };

  if (tab === "lessons" && open) {
    const lesson = LESSONS[open.idx];
    return (
      <div className="app">
        <LessonView
          key={open.key}
          lesson={lesson}
          index={open.idx}
          startStep={firstOpenStep(progress, open.idx)}
          hasNext={open.idx + 1 < LESSONS.length}
          onPass={(s) => markDone(lesson.id, s)}
          onBack={() => setOpen(null)}
          onNextLesson={() => setOpen({ idx: open.idx + 1, key: Date.now() })}
        />
      </div>
    );
  }

  return (
    <div className="app">
      <main className={tab === "free" ? "page page-free" : "page"}>
        {tab === "lessons" && (
          <div className="wrap">
            <header className="top">
              <h1>Linux コマンド練習</h1>
              <div className="overall">
                <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={totalSteps} aria-valuenow={doneSteps} aria-label="全体の進み具合">
                  <span style={{ width: `${(doneSteps / totalSteps) * 100}%` }} />
                </div>
                <span className="muted small">
                  {doneSteps}/{totalSteps}
                </span>
              </div>
            </header>
            <ol className="lesson-list">
              {LESSONS.map((l, i) => {
                const done = progress[l.id]?.length ?? 0;
                const complete = done >= l.steps.length;
                return (
                  <li key={l.id}>
                    <button className={complete ? "lesson-card complete" : "lesson-card"} type="button" onClick={() => setOpen({ idx: i, key: Date.now() })}>
                      <span className="num">{complete ? "✓" : i + 1}</span>
                      <span className="body">
                        <span className="title">{l.title}</span>
                        <span className="goal">{l.goal}</span>
                      </span>
                      <span className="count">
                        {done}/{l.steps.length}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            {doneSteps > 0 && (
              <button
                className="btn ghost small reset"
                type="button"
                onClick={() => {
                  if (window.confirm("進み具合を全部消して、最初からにしますか？")) resetAll();
                }}
              >
                進み具合を消す
              </button>
            )}
          </div>
        )}

        {tab === "free" && (
          <div className="free">
            <div className="free-head">
              <h1>自由に試す</h1>
              <button
                className="btn small"
                type="button"
                onClick={() => {
                  freeRef.current?.reset(baseShell());
                  freeRef.current?.note("最初の状態に戻しました。");
                  setFreeKey((k) => k + 1);
                }}
              >
                元に戻す
              </button>
            </div>
            <TerminalView key={freeKey} term={freeRef.current} prefill={prefill} />
          </div>
        )}

        {tab === "sheet" && (
          <div className="wrap">
            <header className="top">
              <h1>早見表</h1>
            </header>
            <nav className="sheet-nav" aria-label="分類">
              {CHEATSHEET.map((c, i) => (
                <a key={c.title} href={`#cat-${i}`}>
                  {c.title}
                </a>
              ))}
            </nav>
            {CHEATSHEET.map((c, i) => (
              <section key={c.title} id={`cat-${i}`} className="sheet-cat">
                <h2>{c.title}</h2>
                {c.entries.map((e) => (
                  <div key={e.key} className="entry">
                    <div className="entry-head">
                      <code className="entry-key">{e.key}</code>
                      <span>{e.summary}</span>
                    </div>
                    <ul>
                      {e.examples.map((x) => (
                        <li key={x.cmd}>
                          <code>{x.cmd}</code>
                          <span className="muted small">{x.desc}</span>
                          <button className="btn small try" type="button" onClick={() => tryIt(x.cmd)} aria-label={`${x.cmd} を試す`}>
                            試す
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </section>
            ))}
          </div>
        )}
      </main>

      <nav className="tabs" aria-label="画面の切り替え">
        {(
          [
            ["lessons", "レッスン"],
            ["free", "自由に試す"],
            ["sheet", "早見表"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" className={tab === id ? "on" : ""} aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
