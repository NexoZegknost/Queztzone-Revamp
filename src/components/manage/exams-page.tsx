"use client";

import Link from "next/link";
import { useState } from "react";
import { LoadError } from "@/components/bank/load-error";
import { buttonVariants } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { useApi } from "@/hooks/use-api";
import { dateTime, modeNames } from "@/lib/format";
import { status, type ListedExam } from "@/lib/manage";
import { cn } from "@/lib/utils";
import { card } from "./fields";
import { Share } from "./share";

const STATUSES = ["Đang mở", "Sắp mở", "Đã đóng", "Riêng tư", "Bị ẩn"];

export function ExamsPage() {
  const { data, error, reload } = useApi<{ exams: ListedExam[] }>("/manage/exams");
  const [filter, setFilter] = useState("");
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <p className="loading text-muted-foreground">Đang tải bài kiểm tra…</p>;
  const exams = data.exams.filter((e) => !filter || status(e) === filter);

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px]/tight font-extrabold">Bài kiểm tra</h1>
        <Link href="/bai-kiem-tra/moi" className={buttonVariants()}>
          Tạo bài kiểm tra
        </Link>
      </div>
      {data.exams.length > 0 ? (
        <NativeSelect
          aria-label="Lọc theo trạng thái"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="mb-4 max-w-60"
        >
          <option value="">Mọi trạng thái</option>
          {STATUSES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </NativeSelect>
      ) : (
        <p className="text-muted-foreground">Chưa có bài kiểm tra nào. Mỗi bài lấy câu hỏi từ một gói câu hỏi.</p>
      )}
      {data.exams.length > 0 && !exams.length && <p className="text-muted-foreground">Không có bài nào ở trạng thái này.</p>}
      <ul className="grid gap-4">
        {exams.map((e) => (
          <li key={e.id} className={card}>
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <h2 className="min-w-0 text-lg font-bold wrap-anywhere">
                <Link href={`/bai-kiem-tra/${e.id}`} className="outline-ring hover:underline focus-visible:outline-2">
                  {e.title}
                </Link>
              </h2>
              <span className="rounded-[10px] bg-muted px-3 py-1 text-sm font-semibold">{status(e)}</span>
            </div>
            <p className="text-muted-foreground">
              {[
                modeNames[e.mode],
                `${e.questionCount} câu`,
                e.mode !== "arena" && (e.timeLimitMinutes ? `${e.timeLimitMinutes} phút` : "không giới hạn thời gian"),
                e.maxAttempts && `tối đa ${e.maxAttempts} lần`,
                e.needsSafekey && "có mã khóa",
                e.needsJoinkey && "cần mã làm bài",
              ]
                .filter(Boolean)
                .join(", ")}
              .{e.opensAt && ` Mở lúc ${dateTime(e.opensAt)}.`}
              {e.closesAt && ` Đóng lúc ${dateTime(e.closesAt)}.`}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <Link href={`/bai-kiem-tra/${e.id}?muc=luot-lam`} className={cn(buttonVariants({ variant: "outline" }))}>
                {e.attemptCount} lượt làm
              </Link>
              {e.ungraded > 0 && (
                <Link href={`/bai-kiem-tra/${e.id}?muc=cham-bai`} className={cn(buttonVariants({ variant: "outline" }))}>
                  {e.ungraded} bài chờ chấm
                </Link>
              )}
              {e.newFeedback > 0 && (
                <Link href={`/bai-kiem-tra/${e.id}?muc=gop-y`} className={cn(buttonVariants({ variant: "outline" }))}>
                  {e.newFeedback} góp ý mới
                </Link>
              )}
              {e.access !== "private" && <Share title={e.title} code={e.code} />}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
