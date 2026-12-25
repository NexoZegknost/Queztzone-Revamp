"use client";

import Link from "next/link";
import { LoadError } from "@/components/bank/load-error";
import { outcomeText, Review } from "@/components/exam/result";
import { useApi } from "@/hooks/use-api";
import type { Result } from "@/lib/api";
import { dateTime, duration, points } from "@/lib/format";
import { card, textLink } from "./fields";

/** Bài làm của một học sinh. Giáo viên luôn thấy điểm và đáp án, kể cả khi học sinh chưa thấy. */
export function Submission({ examId, attemptId }: { examId: string; attemptId: string }) {
  const { data: result, error, reload } = useApi<Result>(`/manage/attempts/${encodeURIComponent(attemptId)}/result`);
  if (error) return <LoadError error={error} reload={reload} />;
  if (!result) return <p className="loading text-muted-foreground">Đang tải bài làm…</p>;
  const { score, maxScore, submittedBecause } = result;
  return (
    <>
      <Link href={`/bai-kiem-tra/${examId}?muc=luot-lam`} className={textLink}>
        Về danh sách lượt làm
      </Link>
      <section className={`${card} mt-3 mb-6`}>
        <h2 className="text-[22px] font-bold wrap-anywhere">
          {result.learnerName}
          {result.guest && <span className="text-base font-normal text-muted-foreground"> (khách)</span>}
        </h2>
        <p className="my-1 text-lg">{score === null ? "Chờ chấm" : <b>{points(score)} / {points(maxScore)} điểm</b>}</p>
        <div className="space-y-1 text-muted-foreground">
          {result.retry && <p>Lượt luyện lại các câu sai.</p>}
          <p>{outcomeText(result.questions ?? [])}</p>
          <p>
            Bắt đầu lúc {dateTime(result.startedAt)}, nộp lúc {dateTime(result.submittedAt)}, làm trong {duration(result.durationSeconds)}.
          </p>
          {submittedBecause && (
            <p>{submittedBecause === "time" ? "Bài tự nộp khi hết giờ." : "Bài bị nộp vì mở trên thiết bị thứ hai."}</p>
          )}
        </div>
      </section>
      <Review groups={result.groups} questions={result.questions ?? []} who="Học sinh" />
    </>
  );
}
