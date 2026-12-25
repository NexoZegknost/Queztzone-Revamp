"use client";

import Link from "next/link";
import { LoadError } from "@/components/bank/load-error";
import { Button, buttonVariants } from "@/components/ui/button";
import { usePages } from "@/hooks/use-pages";
import type { PastAttempt } from "@/lib/api";
import { dateTime, duration, modeNames, points } from "@/lib/format";

export function PastAttempts() {
  const { items, error, reload, more } = usePages<"attempts", PastAttempt>("/attempts", "attempts");
  if (error) return <LoadError error={error} reload={reload} />;
  if (!items) return <p className="loading text-muted-foreground">Đang tải các bài đã làm…</p>;
  return (
    <>
      <h1 className="mb-5 text-[28px]/tight font-extrabold">Bài đã làm</h1>
      {!items.length && (
        <p className="text-muted-foreground">
          Chưa có bài nào. Bài bạn nộp khi đã đăng nhập sẽ hiện ở đây.
        </p>
      )}
      <ul className="grid gap-4">
        {items.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-[18px] border bg-card p-4.5 sm:p-5.5">
            <div className="min-w-0 flex-[2_1_240px]">
              <h2 className="text-lg font-bold wrap-anywhere">{a.title}</h2>
              <p className="text-sm text-muted-foreground">
                {a.mode !== "exam" && `${modeNames[a.mode]}${a.retry ? ", luyện lại các câu chưa đúng" : ""}. `}
                Nộp lúc {dateTime(a.submittedAt)}. Làm trong {duration(a.durationSeconds)}.
              </p>
            </div>
            <p className="flex-[1_1_140px]">
              {a.score === null ? (
                <span className="text-muted-foreground">
                  {a.ungraded > 0
                    ? "Chờ giáo viên chấm tự luận"
                    : `Điểm công bố sau ${a.closesAt ? `${dateTime(a.closesAt)}, khi đề đóng` : "khi đề đóng"}`}
                </span>
              ) : (
                <b className="text-lg">
                  {points(a.score)} / {points(a.maxScore)}
                </b>
              )}
            </p>
            <Link
              href={`/bai-da-lam/${a.id}`}
              aria-label={`Xem chi tiết ${a.title}, nộp lúc ${dateTime(a.submittedAt)}`}
              className={buttonVariants({ variant: "secondary" })}
            >
              Xem chi tiết
            </Link>
          </li>
        ))}
      </ul>
      {more && (
        <Button variant="ghost" className="mt-4" onClick={more}>
          Xem thêm
        </Button>
      )}
    </>
  );
}
