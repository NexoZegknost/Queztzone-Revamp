import { useEffect, useState } from "react";
import { api } from "@/lib/api";

/** Tải dữ liệu từ trình duyệt, tải lại mỗi khi trang hiện ra. */
export function useApi<T>(path: string) {
  const [state, setState] = useState<{ path: string; data?: T; error?: unknown }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    api<T>(path).then(
      (data) => live && setState({ path, data }),
      (error) => live && setState({ path, error }),
    );
    return () => {
      live = false;
    };
  }, [path, attempt]);
  const current = state?.path === path ? state : undefined;
  return { data: current?.data, error: current?.error, reload: () => setAttempt((n) => n + 1) };
}
