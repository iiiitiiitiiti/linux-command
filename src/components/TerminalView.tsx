import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Terminal, TermEvent } from "../shell/terminal";

type Props = {
  term: Terminal;
  /** 外から入力欄に入れたい文字。nonce が変わるたびに入る */
  prefill?: { text: string; nonce: number };
  onEvent?: (ev: TermEvent) => void;
  /** 入力欄のすぐ上に置くもの（お題の1行など）。キーボードが出ても見える */
  above?: ReactNode;
};

const KEYS: { label: string; insert?: string; action?: "tab" | "up" | "down" | "ctrlc"; aria?: string }[] = [
  { label: "Tab", action: "tab" },
  { label: "↑", action: "up", aria: "前のコマンド" },
  { label: "↓", action: "down", aria: "次のコマンド" },
  { label: "Ctrl+C", action: "ctrlc" },
  { label: "-", insert: "-" },
  { label: "/", insert: "/" },
  { label: "~", insert: "~" },
  { label: ".", insert: "." },
  { label: "*", insert: "*" },
  { label: "|", insert: " | " },
  { label: ">", insert: " > " },
  { label: '"', insert: '"' },
  { label: "$", insert: "$" },
  { label: ":", insert: ":" },
];

/** \x1b[1;34m のような色の印を、色つきの span に直す */
function renderAnsi(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const re = /\x1b\[([0-9;]*)m/g;
  let last = 0;
  let cls = "";
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(cls ? <span key={i++} className={cls}>{text.slice(last, m.index)}</span> : text.slice(last, m.index));
    cls = m[1].endsWith("34") ? "c-dir" : m[1].endsWith("32") ? "c-exe" : "";
    last = re.lastIndex;
  }
  if (last < text.length) parts.push(cls ? <span key={i++} className={cls}>{text.slice(last)}</span> : text.slice(last));
  return parts;
}

export function TerminalView({ term, prefill, onEvent, above }: Props) {
  const [input, setInput] = useState("");
  const [, setTick] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const rerender = () => setTick((t) => t + 1);

  useEffect(() => {
    if (prefill) {
      setInput(prefill.text);
      inputRef.current?.focus();
    }
  }, [prefill]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  });

  const emit = (ev: TermEvent | null) => {
    rerender();
    if (ev) onEvent?.(ev);
  };

  const run = () => {
    const ev = term.submit(input);
    setInput("");
    emit(ev);
  };

  const press = (k: (typeof KEYS)[number]) => {
    const el = inputRef.current;
    if (k.action === "tab") setInput(term.tab(input));
    else if (k.action === "up") setInput(term.historyMove(input, -1));
    else if (k.action === "down") setInput(term.historyMove(input, 1));
    else if (k.action === "ctrlc") {
      const ev = term.ctrlC(input);
      setInput("");
      emit(ev);
      return;
    } else if (k.insert && el) {
      const start = el.selectionStart ?? input.length;
      const end = el.selectionEnd ?? input.length;
      // 直前が空白なら、記号の前の空白は重ねない
      let ins = k.insert;
      if (ins.startsWith(" ") && (start === 0 || input[start - 1] === " ")) ins = ins.trimStart();
      const next = input.slice(0, start) + ins + input.slice(end);
      setInput(next);
      requestAnimationFrame(() => el.setSelectionRange(start + ins.length, start + ins.length));
    }
    rerender();
  };

  const mode = term.mode;

  return (
    <div className="term" onClick={(e) => (e.target as HTMLElement).closest("button") || window.getSelection()?.toString() || inputRef.current?.focus()}>
      <div className="term-out" ref={scrollRef} aria-live="polite">
        {term.lines.map((l, i) => (
          <div key={i} className={`tl tl-${l.kind}`}>
            {l.kind === "out" ? renderAnsi(l.text) : l.text}
          </div>
        ))}
        {mode?.kind === "follow" && <div className="tl tl-wait">▍</div>}
      </div>
      {above}
      <form
        className="term-in"
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        <label className="prompt" htmlFor="cmd">
          {term.promptText()}
        </label>
        <input
          id="cmd"
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.nativeEvent.isComposing || e.keyCode === 229)) {
              e.preventDefault();
              return;
            }
            if (e.key === "Tab") {
              e.preventDefault();
              press(KEYS[0]);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              press(KEYS[1]);
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              press(KEYS[2]);
            } else if (e.key === "c" && e.ctrlKey) {
              e.preventDefault();
              press(KEYS[3]);
            }
          }}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          aria-label="コマンドを入力"
          placeholder={mode?.kind === "follow" ? "Ctrl+C で止める" : mode?.kind === "less" ? "q で閉じる" : mode?.kind === "vim" ? ":q! で抜ける" : ""}
        />
        <button className="run" type="submit">
          実行
        </button>
      </form>
      <div className="keybar" role="toolbar" aria-label="記号とキー">
        {KEYS.map((k) => (
          <button
            key={k.label}
            type="button"
            className={k.action ? "key key-action" : "key"}
            aria-label={k.aria ?? k.label}
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => press(k)}
          >
            {k.label}
          </button>
        ))}
      </div>
    </div>
  );
}
