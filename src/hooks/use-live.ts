import { useCallback, useEffect, useRef, useState } from "react";
import { type Live, nextPoll } from "@/lib/live";

type State<T> = { data?: T; error?: unknown; endsAt: number };

/** Hỏi server lặp lại theo nhịp của phòng thi. load và read phải là hàm cố định. */
export function useLive<T>(load: (old: T | undefined) => Promise<T>, read: (data: T) => Live | null) {
  const [state, setState] = useState<State<T>>({ endsAt: 0 });
  const refresh = useRef(() => {});

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let turn = 0;
    let data: T | undefined;
    const run = async () => {
      clearTimeout(timer);
      const mine = ++turn; // trả lời của lần hỏi cũ thì bỏ
      let wait: number | null = 2000;
      try {
        const next = await load(data);
        if (mine !== turn) return;
        data = next;
        const live = read(next);
        setState({ data, endsAt: Date.now() + (live?.seconds ?? 0) * 1000 });
        wait = nextPoll(live);
      } catch (error) {
        if (mine !== turn) return;
        setState((old) => ({ ...old, error }));
      }
      if (wait !== null) timer = setTimeout(run, wait);
    };
    const shown = () => document.visibilityState === "visible" && void run();
    refresh.current = () => void run();
    void run();
    document.addEventListener("visibilitychange", shown);
    return () => {
      turn = -1;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", shown);
    };
  }, [load, read]);

  return { ...state, refresh: useCallback(() => refresh.current(), []) };
}
