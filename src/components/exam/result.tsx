"use client";

import { ClockIcon, LockIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useState } from "react";
import { LoadError } from "@/components/bank/load-error";
import { Content, readBlank } from "@/components/content";
import { Notice } from "@/components/notice";
import { Button, buttonVariants } from "@/components/ui/button";
import { useApi } from "@/hooks/use-api";
import { api, errorCode, errorText, examPath, type Result, type ResultQuestion } from "@/lib/api";
import { dateTime, duration, points } from "@/lib/format";
import { groupLabel } from "@/lib/layout";
import { forgetAttempt, readStore, rememberUnfinished } from "@/lib/storage";
import { AnswerReview, Explanation, OutcomeLine } from "./answer-review";
import { FeedbackForm } from "./feedback-form";
import { Leaderboard } from "./leaderboard";

export function ResultView({ params }: Pick<PageProps<"/bai/[code]/ket-qua">, "params">) {
  const { code } = use(params);
  const path = `${examPath(code)}/attempt`;
  const { data: result, error, reload } = useApi<Result>(`${path}/result`);

  const [late] = useState(() => readStore<number>(`late:${code}`));
  useEffect(() => {
    if (result) forgetAttempt(code);
  }, [result, code]);

  if (error) {
    const unsubmitted = errorCode(error) === "not_submitted";
    const missing = ["no_attempt", "not_found"].includes(errorCode(error));
    if (unsubmitted || missing)
      return (
        <Notice
          title={unsubmitted ? "Bài chưa nộp" : "Không có kết quả trên trình duyệt này"}
          actions={
            <Link href={`/bai/${code}${unsubmitted ? "/lam-bai" : ""}`} className={buttonVariants()}>
              {unsubmitted ? "Làm tiếp" : "Mở trang của bài"}
            </Link>
          }
        >
          <p>
            {unsubmitted
              ? "Nộp bài xong thì kết quả hiện ở đây."
              : "Kết quả chỉ xem lại được trên trình duyệt đã nộp bài, hoặc khi đăng nhập đúng tài khoản đã làm bài."}
          </p>
        </Notice>
      );
    return (
      <Notice title="Chưa tải được kết quả" actions={<Button onClick={reload}>Thử lại</Button>}>
        <p>{errorText(error)}</p>
      </Notice>
    );
  }
  if (!result) return <p className="loading text-muted-foreground">Đang tải kết quả…</p>;
  return <Details result={result} path={path} late={late} latest />;
}

/** Một lượt đã nộp của tài khoản, mở từ "Bài đã làm". */
export function PastResult({ params }: Pick<PageProps<"/bai-da-lam/[id]">, "params">) {
  const path = `/attempts/${encodeURIComponent(use(params).id)}`;
  const { data: result, error, reload } = useApi<Result>(`${path}/result`);
  if (error) return <LoadError error={error} reload={reload} />;
  if (!result) return <p className="loading text-muted-foreground">Đang tải kết quả…</p>;
  return <Details result={result} path={path} />;
}

/** `latest`: luyện lại luôn bắt đầu từ lượt mới nhất của bài, nên chỉ hiện nút ở kết quả của lượt đó. */
function Details({ result, path, late, latest }: { result: Result; path: string; late?: number | null; latest?: boolean }) {
  return (
    <div className="mx-auto max-w-210">
      <Summary result={result} late={late} canRetry={latest} />
      {result.mode === "arena" && <Leaderboard code={result.code} />}
      {result.questions && <Review groups={result.groups} questions={result.questions} />}
      <FeedbackForm path={path} questionCount={result.questionCount} />
    </div>
  );
}

/** Luyện lại các câu chưa được trọn điểm, kể cả câu bỏ trống. */
function Retry({ code, count }: { code: string; count: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function retry() {
    setBusy(true);
    setError("");
    try {
      await api(`${examPath(code)}/attempt/retry`, { method: "POST" });
      forgetAttempt(code);
      rememberUnfinished(code);
      router.push(`/bai/${code}/lam-bai`);
    } catch (error) {
      setError(errorText(error));
      setBusy(false);
    }
  }
  return (
    <>
      <Button onClick={retry} disabled={busy}>
        Luyện lại {count} câu chưa đúng
      </Button>
      {error && (
        <p role="alert" className="basis-full font-medium text-destructive">
          {error}
        </p>
      )}
    </>
  );
}

export function outcomeText(questions: ResultQuestion[]) {
  const count = (kind: string) => questions.filter((q) => q.outcome === kind).length;
  return `Đúng ${count("right")}${count("partial") ? `, đúng một phần ${count("partial")}` : ""}, sai ${count("wrong")}, bỏ trống ${count("blank")}${count("ungraded") ? `, chờ chấm ${count("ungraded")}` : ""} trên ${questions.length} câu.`;
}

function Summary({ result, late, canRetry }: { result: Result; late?: number | null; canRetry?: boolean }) {
  const { code, title, mode, score, maxScore, questions, submittedBecause, unanswered, questionCount } = result;
  const count = (kind: string) => questions?.filter((q) => q.outcome === kind).length ?? 0;
  const missed = questionCount - count("right") - count("ungraded");
  const retry = canRetry && mode === "practice" && missed > 0;
  const lost = questions?.reduce((sum, q) => sum - Math.min(0, q.score ?? 0), 0);
  const afterClose = result.closesAt ? `sau ${dateTime(result.closesAt)}, khi đề đóng` : "sau khi đề đóng";
  return (
    <section className="mb-8 flex flex-wrap items-center gap-x-7 gap-y-5 rounded-[18px] border bg-card p-4.5 sm:p-5.5">
      <div className="grid size-32 flex-none place-content-center rounded-3xl bg-[#cfe0ff] p-2 text-center text-[#10203c]">
        {score === null ? (
          <>
            {result.ungraded ? <ClockIcon aria-hidden className="mx-auto size-10" /> : <LockIcon aria-hidden className="mx-auto size-10" />}
            <span className="mt-1 text-[15px] font-semibold">{result.ungraded ? "Chờ chấm" : "Chưa có điểm"}</span>
          </>
        ) : (
          <>
            <span className={`leading-none font-extrabold ${points(score).length > 4 ? "text-3xl" : "text-[40px]"}`}>{points(score)}</span>
            <span className="mt-1 text-[15px] font-semibold">trên {points(maxScore)} điểm</span>
          </>
        )}
      </div>
      <div className="flex-[1_1_17rem]">
        <p>
          <b className="font-semibold">{result.learnerName}</b>
          <br />
          {title}
          {result.retry && " (luyện lại các câu chưa đúng)"}
        </p>
        <h1 className="my-1 text-[26px] font-bold text-balance">
          {{
            time: "Hết giờ, bài đã tự nộp",
            devices: "Bài đã được nộp vì mở trên hai thiết bị",
            none: mode === "practice" && !missed && !result.ungraded ? "Bạn đã làm đúng hết các câu" : "Đã nộp bài",
          }[submittedBecause ?? "none"]}
        </h1>
        <div className="space-y-1 text-muted-foreground">
          {submittedBecause === "devices" && (
            <p>Bài mở cùng lúc ở hai thiết bị lần thứ hai, nên được nộp với các câu đã lưu.</p>
          )}
          <p>
            {questions
              ? outcomeText(questions)
              : `Bỏ trống ${unanswered} trên ${questionCount} câu.`}{" "}
            Thời gian làm: {duration(result.durationSeconds)}.
          </p>
          {!!lost && <p>Điểm bị trừ do trả lời sai: {points(lost)} (điểm của các câu, chưa quy về thang).</p>}
          {!!late && (
            <p className="text-destructive">Có {late} câu gửi tới sau khi hết giờ nên không được tính.</p>
          )}
          {result.ungraded > 0 && (
            <p>
              Còn {result.ungraded} câu tự luận chờ giáo viên chấm. Chấm xong thì bài mới có điểm
              {result.guest && ", mở lại trang này trên đúng trình duyệt này để xem"}.
            </p>
          )}
          {score === null && (!result.ungraded || result.showScore === "after_close") && (
            <p>Điểm được công bố {afterClose}.</p>
          )}
          {!questions && (
            <p>
              {result.showAnswers === "never"
                ? "Giáo viên không công bố đáp án của đề này."
                : `Xem được đáp án ${afterClose}. ${result.guest ? "Mở lại trang này trên đúng trình duyệt này để xem." : "Xem lại ở mục Bài đã làm."}`}
            </p>
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-2.5">
          {retry && <Retry code={code} count={missed} />}
          {mode !== "arena" && (
            <Link href={`/bai/${code}`} className={buttonVariants({ variant: retry ? "secondary" : "default" })}>
              {mode === "practice" ? "Luyện lại từ đầu" : "Làm lại đề này"}
            </Link>
          )}
          <Link href="/" className={buttonVariants({ variant: "secondary" })}>
            Chọn đề khác
          </Link>
        </div>
      </div>
    </section>
  );
}

export function Review({ groups, questions, who = "Bạn" }: { groups: Result["groups"]; questions: ResultQuestion[]; who?: string }) {
  const [onlyMissed, setOnlyMissed] = useState(false);
  const shown = questions.filter((q) => !onlyMissed || q.outcome !== "right");
  return (
    <>
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[22px] font-bold">Xem lại bài</h2>
        <div role="group" aria-label="Lọc câu hỏi" className="flex flex-wrap gap-2">
          {[false, true].map((missed) => (
            <Button
              key={String(missed)}
              variant="outline"
              aria-pressed={onlyMissed === missed}
              onClick={() => setOnlyMissed(missed)}
              className="font-medium aria-pressed:border-ring aria-pressed:bg-accent"
            >
              {missed ? "Câu cần xem lại" : "Tất cả"}
            </Button>
          ))}
        </div>
      </div>
      {!shown.length && <p className="rounded-[18px] border bg-card p-5.5">{who} trả lời đúng tất cả các câu.</p>}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5">
        {shown.map((question, i) => {
          const group = groups.find((g) => g.id === question.groupId);
          const firstOfGroup = group && shown[i - 1]?.groupId !== group.id;
          return (
            <article key={question.position} className="rounded-[18px] border bg-card p-4.5 sm:p-5.5">
              <OutcomeLine question={question} />
              {firstOfGroup && (
                <div className="mt-3 border-b pb-4">
                  <p className="mb-1 font-semibold">
                    {groupLabel(
                      questions.filter((q) => q.groupId === group.id).map((q) => q.position - 1),
                    )}
                  </p>
                  <Content text={group.prompt} />
                </div>
              )}
              <Content
                text={question.prompt}
                blank={question.type === "fill_blank" ? readBlank : undefined}
                className="mt-2 mb-3 text-lg font-semibold"
              />
              <AnswerReview question={question} who={who} />
              <Explanation question={question} />
            </article>
          );
        })}
      </div>
    </>
  );
}
