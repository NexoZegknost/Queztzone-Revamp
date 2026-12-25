import { useLayoutEffect, useState, type ReactNode } from "react";

/** Next.js giữ lại trang đã rời đi. Trang soạn thì mở lại từ đầu, để không hiện nội dung cũ. */
export function Fresh({ children }: { children: ReactNode }) {
  const [visit, setVisit] = useState(0);
  useLayoutEffect(() => () => setVisit((n) => n + 1), []);
  return <div key={visit}>{children}</div>;
}
