import { useCallback, useState } from "react";

const KEY = "linux-command:v1";

/** レッスンの id → 合格したステップの番号 */
export type Progress = Record<string, number[]>;

function load(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as unknown) : null;
    return v && typeof v === "object" ? (v as Progress) : {};
  } catch {
    return {};
  }
}

function save(p: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // 保存できない環境（プライベートブラウズなど）では、その場かぎりで動かす
  }
}

export function useProgress() {
  const [progress, setProgress] = useState<Progress>(load);

  const markDone = useCallback((lessonId: string, step: number) => {
    setProgress((prev) => {
      const done = prev[lessonId] ?? [];
      if (done.includes(step)) return prev;
      const next = { ...prev, [lessonId]: [...done, step].sort((a, b) => a - b) };
      save(next);
      return next;
    });
  }, []);

  const resetAll = useCallback(() => {
    save({});
    setProgress({});
  }, []);

  return { progress, markDone, resetAll };
}
