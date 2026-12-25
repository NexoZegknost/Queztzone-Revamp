"use client";

import { XIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { missing } from "@/lib/answer";
import { isLocked, type Attempt, type Exam } from "@/lib/api";
import type { AttemptSession, Entry, Snapshot } from "@/lib/attempt-session";
import { points } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Feedback, QuestionCard, SharedPrompt } from "./question";
import { ResumeCode } from "./resume-code";

/** Từng câu một, mỗi câu có giờ riêng và không quay lại được. */
export function Arena({
  session,
  state,
  exam,
  attempt,
}: {
  session: AttemptSession;
  state: Snapshot;
  exam: Exam;
  attempt: Attempt;
}) {
  const { questions, groups } = attempt;
  const total = exam.attempt!.questionCount;
  const question = questions.at(-1);
  const position = question?.position;
  const locked = !!question && isLocked(question);
  const [codeOpen, setCodeOpen] = useState(!!attempt.resumeCode && attempt.secondsElapsed < 30);
  const group = groups.find((g) => g.id === question?.groupId);
  const score = questions.reduce((sum, q) => sum + (isLocked(q) ? (q.score ?? 0) : 0), 0);
  const disabled = state.phase !== "open" || state.locking;
  const onEntry = useCallback((at: number, change: Partial<Entry>) => session.setEntry(at, change), [session]);

  useEffect(() => {
    scrollTo(0, 0); // không trả về, vì trình duyệt mới trả về một Promise
  }, [position]);

  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="flex min-h-16 items-center gap-3 px-2 py-2.5 sm:gap-6 sm:px-5">
          <Link
            href="/"
            aria-label="Về trang chủ, đồng hồ vẫn chạy"
            className={buttonVariants({ variant: "ghost", size: "icon" })}
          >
            <XIcon className="size-6" />
          </Link>
          <p className="hidden min-w-0 flex-1 truncate font-semibold sm:block">{exam.title}</p>
          <p className="ml-auto text-right">
            <span className="block text-[13px] leading-tight text-muted-foreground">Điểm</span>
            <b className="block text-[19px] leading-tight tabular-nums">{points(score)}</b>
          </p>
          <QuestionClock key={position} endsAt={locked || !question ? null : state.questionEndsAt} />
        </div>
        <div
          role="progressbar"
          aria-label="Số câu đã qua"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={questions.filter(isLocked).length}
          className="h-1 bg-secondary"
        >
          <div className="h-1 bg-primary" style={{ width: `${(questions.filter(isLocked).length / total) * 100}%` }} />
        </div>
        {codeOpen && attempt.resumeCode && <ResumeCode code={attempt.resumeCode} onClose={() => setCodeOpen(false)} />}
        {state.phase === "expired" && (
          <p role="alert" className="border-t bg-notice px-5 py-3 font-semibold">
            Đấu trường đã đóng. Đang nộp các câu đã chốt…
          </p>
        )}
      </header>
      <main className="mx-auto grid max-w-210 grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-24">
        <p className="font-semibold text-muted-foreground">
          Câu {position ?? 1} trên {total}
        </p>
        {group && <SharedPrompt group={group} label="Phần dùng chung" />}
        {question && (
          <QuestionCard
            key={question.position}
            question={question}
            entry={state.entries[question.position]}
            onEntry={onEntry}
            disabled={disabled}
            markable={false}
          >
            <Feedback question={question}>
              <Button
                disabled={disabled || missing(question, state.entries[question.position].answer) === "Chưa trả lời"}
                onClick={() => session.lockAnswer(question.position)}
              >
                {state.locking ? "Đang chấm…" : "Chốt câu trả lời"}
              </Button>
              <Button variant="ghost" disabled={disabled} onClick={() => session.lockAnswer(question.position, null)}>
                Bỏ qua câu này
              </Button>
            </Feedback>
          </QuestionCard>
        )}
        <p role="alert" className="font-medium text-destructive">
          {state.lockError}
        </p>
        {state.finished ? (
          <Link href={`/bai/${exam.code}/ket-qua`} className={buttonVariants({ className: "justify-self-end" })}>
            Xem kết quả và bảng xếp hạng
          </Link>
        ) : (
          (locked || !question) && (
            <Button className="justify-self-end" disabled={disabled} onClick={session.next}>
              {state.locking ? "Đang mở câu…" : question ? "Câu tiếp theo" : "Mở câu đầu tiên"}
            </Button>
          )
        )}
      </main>
      <Dialog open={state.warned}>
        <DialogContent showCloseButton={false} className="p-5.5 text-base sm:max-w-120">
          <DialogTitle className="text-xl font-bold">Bài này đang mở ở nơi khác</DialogTitle>
          <DialogDescription className="text-base text-foreground">
            Bạn làm tiếp được ở đây, còn thiết bị kia đã ngừng nhận câu trả lời. Đây là lần nhắc duy nhất: nếu bài
            lại được mở trên hai thiết bị cùng lúc, bài sẽ bị nộp ngay. Đồng hồ của câu vẫn đang chạy.
          </DialogDescription>
          <Button onClick={session.dismissWarning}>Tôi hiểu, làm tiếp</Button>
        </DialogContent>
      </Dialog>
    </>
  );
}

function QuestionClock({ endsAt }: { endsAt: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endsAt === null) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [endsAt]);
  const left = endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));
  return (
    <p role="timer" className={cn("min-w-20 text-right", left !== null && left <= 5 && "text-destructive")}>
      <span className="block text-[13px] leading-tight">Còn lại</span>
      <b className="block text-[19px] leading-tight tabular-nums">{left === null ? "–" : `${left} giây`}</b>
    </p>
  );
}
