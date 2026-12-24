"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { api, type Exam, examPath } from "@/lib/api";
import { duration } from "@/lib/format";
import { deviceId, forgetAttempt, unfinishedCodes } from "@/lib/storage";

/** Các bài đang làm dở trên trình duyệt này. Bài đã nộp hoặc hết giờ thì xóa khỏi máy. */
export function Unfinished() {
  const [exams, setExams] = useState<Exam[]>([]);

  useEffect(() => {
    let live = true;
    const load = async (code: string) => {
      const exam = await api<Exam>(`${examPath(code)}?deviceId=${deviceId()}`).catch(() => null);
      if (!exam) return [];
      if (exam.attempt && !exam.attempt.submitted && exam.attempt.secondsLeft !== 0) return [exam];
      forgetAttempt(code);
      return [];
    };
    void Promise.all(unfinishedCodes().map(load)).then((found) => live && setExams(found.flat()));
    return () => {
      live = false;
    };
  }, []);

  if (!exams.length) return null;
  return (
    <section className="mb-9">
      <h2 className="mb-3 text-[17px] font-semibold">Bài đang làm dở</h2>
      <div className="grid gap-4">
        {exams.map(({ code, title, attempt }) => (
          <article
            key={code}
            className="flex flex-wrap items-center gap-x-6 gap-y-4 rounded-[18px] border bg-card p-5.5"
          >
            <div className="flex-[1_1_16rem]">
              <h3 className="text-xl font-bold text-balance">{title}</h3>
              <p className="mt-1 text-muted-foreground">
                {attempt!.learnerName}, đã trả lời {attempt!.answered}/{attempt!.questionCount} câu
                {attempt!.secondsLeft !== null && `, còn ${duration(attempt!.secondsLeft)}`}
              </p>
            </div>
            <Link href={`/bai/${code}/lam-bai`} className={buttonVariants()}>
              Làm tiếp
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}
