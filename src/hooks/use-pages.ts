import { useEffect, useState } from "react";
import { api } from "@/lib/api";

const PAGE = 100; // như server

/** Danh sách dài, server trả mỗi lần một phần. Mỗi lần tải lại lấy mọi phần đang hiện, vì thứ tự có thể đã đổi. */
export function usePages<K extends string, T extends { id: string }>(path: string, key: K) {
  const [pages, setPages] = useState(1);
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{ items: T[]; total: number; error?: unknown }>();
  useEffect(() => {
    let live = true;
    Promise.all(
      Array.from({ length: pages }, (_, i) =>
        api<Record<K, T[]> & { total: number }>(`${path}${path.includes("?") ? "&" : "?"}offset=${i * PAGE}`),
      ),
    ).then(
      (parts) => {
        if (!live) return;
        // Có dòng mới giữa hai lần tải thì một dòng có thể nằm ở cả hai phần.
        const items = [...new Map(parts.flatMap((p) => p[key]).map((item) => [item.id, item])).values()];
        setState({ items, total: parts[0].total });
      },
      (error) => live && setState({ items: [], total: 0, error }),
    );
    return () => {
      live = false;
    };
  }, [path, key, pages, version]);
  return {
    items: state?.items,
    total: state?.total,
    error: state?.error,
    reload: () => setVersion((n) => n + 1),
    more: state && pages * PAGE < state.total ? () => setPages(pages + 1) : undefined,
  };
}
