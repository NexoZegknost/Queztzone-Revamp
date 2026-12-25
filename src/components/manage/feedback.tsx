"use client";

import Link from "next/link";
import { useState } from "react";
import { LoadError } from "@/components/bank/load-error";
import { Button } from "@/components/ui/button";
import { usePages } from "@/hooks/use-pages";
import { api, errorText } from "@/lib/api";
import { dateTime } from "@/lib/format";
import type { ListedFeedback } from "@/lib/manage";
import { card, textLink } from "./fields";

export function Feedback({ id }: { id: string }) {
  const { items, error, reload, more } = usePages<"feedback", ListedFeedback>(`/manage/exams/${id}/feedback`, "feedback");
  // Vừa đánh dấu thì góp ý vẫn ở nguyên chỗ, lần mở sau mới xếp lại.
  const [marked, setMarked] = useState<Record<string, boolean>>({});
  const [failure, setFailure] = useState("");
  if (error) return <LoadError error={error} reload={reload} />;
  if (!items) return <p className="loading text-muted-foreground">Đang tải góp ý…</p>;

  async function mark(id: string, read: boolean) {
    setFailure("");
    try {
      await api(`/manage/feedback/${id}`, { method: "PUT", body: { read } });
      setMarked((old) => ({ ...old, [id]: read }));
    } catch (error) {
      setFailure(errorText(error));
    }
  }

  return (
    <>
      {failure && (
        <p role="alert" className="mb-3 rounded-[14px] bg-destructive-muted px-4 py-3 font-medium text-destructive">
          {failure}
        </p>
      )}
      {!items.length && (
        <p className="text-muted-foreground">Chưa có góp ý nào. Người làm gửi được góp ý sau khi nộp bài.</p>
      )}
      <ul className="grid gap-3">
        {items.map((f) => {
          const read = marked[f.id] ?? f.read;
          return (
            <li key={f.id} className={card}>
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <div className="min-w-0">
                  <h2 className="font-bold wrap-anywhere">{f.learnerName}</h2>
                  <p className="text-sm wrap-anywhere text-muted-foreground">
                    {f.email ?? "Khách"}, gửi lúc {dateTime(f.createdAt)}, lượt làm bắt đầu lúc {dateTime(f.startedAt)}
                  </p>
                </div>
                {!read && <span className="rounded-[10px] bg-accent px-3 py-1 text-sm font-semibold">Chưa đọc</span>}
              </div>
              <p className="mt-3 text-sm font-semibold">
                {f.position === null ? (
                  "Về cả bài"
                ) : (
                  <>
                    Về câu {f.position} trong đề của người này,{" "}
                    <Link href={`/ngan-hang/cau/${f.number}`} className={textLink}>
                      mở câu #{f.number} để sửa
                    </Link>
                  </>
                )}
              </p>
              <p className="mt-1 whitespace-pre-wrap wrap-anywhere">{f.message}</p>
              <Button variant="outline" className="mt-3" onClick={() => mark(f.id, !read)}>
                {read ? "Đánh dấu chưa đọc" : "Đánh dấu đã đọc"}
              </Button>
            </li>
          );
        })}
      </ul>
      {more && (
        <Button variant="ghost" className="mt-4" onClick={more}>
          Xem thêm
        </Button>
      )}
    </>
  );
}
