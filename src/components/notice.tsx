import type { ReactNode } from "react";

/** Thông báo thay cho cả trang: không mở được bài, lỗi tải, đang mở ở nơi khác. */
export function Notice({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mx-auto max-w-160 rounded-[18px] border bg-card p-5.5">
      <h1 className="text-xl font-bold">{title}</h1>
      <div className="mt-1 space-y-2 text-muted-foreground">{children}</div>
      {actions && <div className="mt-4.5 flex flex-wrap gap-3">{actions}</div>}
    </div>
  );
}
