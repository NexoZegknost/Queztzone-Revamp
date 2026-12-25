"use client";

import { useCallback, useEffect, useState } from "react";
import { LoadError } from "@/components/bank/load-error";
import { Feedback, QuestionCard, SharedPrompt } from "@/components/exam/question";
import { Button } from "@/components/ui/button";
import { refresh, useApi } from "@/hooks/use-api";
import { missing } from "@/lib/answer";
import { api, type Answer, errorText, type Group } from "@/lib/api";
import type { Entry } from "@/lib/attempt-session";
import { dayMonth, type Reviewed, type ReviewQuestion, type Study } from "@/lib/study";
import { Badges } from "./badges";
import { Streak } from "./streak";

type Round = { groups: Group[]; questions: ReviewQuestion[] };

export function Review() {
  const { data: study, error, reload } = useApi<Study>("/me/study");
  const [round, setRound] = useState<Round>();
  const [summary, setSummary] = useState("");
  const [problem, setProblem] = useState("");
  const [starting, setStarting] = useState(false);
  if (error) return <LoadError error={error} reload={reload} />;
  if (!study) return <p className="loading text-muted-foreground">Đang tải lịch ôn…</p>;

  const start = async () => {
    setStarting(true);
    setProblem("");
    setSummary("");
    try {
      const next = await api<Round>("/me/review");
      if (next.questions.length) setRound(next);
      else reload(); // đã ôn hết ở máy khác
    } catch (error) {
      setProblem(errorText(error));
    }
    setStarting(false);
  };
  if (round)
    return (
      <Questions
        round={round}
        onEnd={(text) => {
          setRound(undefined);
          setSummary(text);
          refresh("/me/study");
        }}
      />
    );

  const { due, scheduled, nextOn } = study;
  return (
    <>
      <h1 className="mb-5 text-[28px]/tight font-extrabold">Ôn tập</h1>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {summary && (
          <p role="status" className="rounded-[14px] bg-accent px-3.5 py-2.5 font-semibold">
            {summary}
          </p>
        )}
        <section className="rounded-[18px] border bg-card p-4.5 sm:p-5.5">
          <h2 className="text-xl font-bold">{due ? `Hôm nay có ${due} câu cần ôn` : "Hôm nay không có câu cần ôn"}</h2>
          <p className="mt-1 text-muted-foreground">
            {scheduled > 0 && nextOn
              ? `${scheduled} câu khác đang chờ, gần nhất là ngày ${dayMonth(nextOn)}.`
              : !due && "Câu bạn làm sai sẽ vào đây một ngày sau, khi đáp án của bài đã được công bố."}
          </p>
          {due > 0 && (
            <Button className="mt-4" disabled={starting} onClick={start}>
              {starting ? "Đang mở…" : "Bắt đầu ôn"}
            </Button>
          )}
          <p role="alert" className="font-medium text-destructive">
            {problem}
          </p>
          <p className="mt-4 text-sm text-muted-foreground">
            Mỗi lần ôn đúng, câu quay lại sau 3, 7, 14 rồi 30 ngày. Đúng năm lần liên tiếp là thuộc. Ôn sai thì ngày mai ôn lại từ đầu.
          </p>
        </section>
        <Streak study={study} />
        <div className="mt-2">
          <Badges study={study} />
        </div>
      </div>
    </>
  );
}

function Questions({ round, onEnd }: { round: Round; onEnd: (summary: string) => void }) {
  const { groups, questions } = round;
  const [index, setIndex] = useState(0);
  const [entry, setEntry] = useState<Entry>({ answer: null, marked: false });
  const [result, setResult] = useState<Reviewed>();
  const [score, setScore] = useState({ right: 0, done: 0 });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const onEntry = useCallback((_: number, change: Partial<Entry>) => setEntry((old) => ({ ...old, ...change })), []);
  useEffect(() => {
    scrollTo(0, 0); // không trả về, vì trình duyệt mới trả về một Promise
  }, [index]);

  const shown = questions[index];
  const question = result ? { ...result.question, position: shown.position } : shown;
  const group = groups.find((g) => g.id === shown.groupId);
  const last = index === questions.length - 1;
  const summary = score.done ? `Bạn vừa ôn ${score.done} câu, đúng ${score.right} câu.` : "";

  const send = async (answer: Answer | null) => {
    setBusy(true);
    setProblem("");
    try {
      const reviewed = await api<Reviewed>(`/me/review/${shown.number}`, { method: "POST", body: { answer } });
      setResult(reviewed);
      setEntry({ answer: reviewed.question.answer, marked: false });
      setScore(({ right, done }) => ({ right: right + Number(reviewed.question.outcome === "right"), done: done + 1 }));
    } catch (error) {
      setProblem(errorText(error));
    }
    setBusy(false);
  };
  const next = () => {
    if (last) return onEnd(summary);
    setIndex(index + 1);
    setEntry({ answer: null, marked: false });
    setResult(undefined);
    setProblem("");
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-semibold text-muted-foreground">
          Ôn tập, câu {index + 1} trên {questions.length}
        </h1>
        <Button variant="ghost" onClick={() => onEnd(summary)}>
          Dừng ôn
        </Button>
      </div>
      {group && <SharedPrompt group={group} label="Phần dùng chung" />}
      <QuestionCard key={index} question={question} entry={entry} onEntry={onEntry} disabled={busy} markable={false}>
        <Feedback question={question}>
          <Button disabled={busy || missing(shown, entry.answer) === "Chưa trả lời"} onClick={() => send(entry.answer)}>
            {busy ? "Đang chấm…" : "Kiểm tra"}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => send(null)}>
            Chưa nhớ, xem đáp án
          </Button>
        </Feedback>
        {result && (
          <p className="mt-4 font-semibold">
            {result.nextOn
              ? `Ôn lại ngày ${dayMonth(result.nextOn)}.`
              : "Bạn đã thuộc câu này, câu không quay lại nữa trừ khi bạn làm sai trong một bài khác."}
          </p>
        )}
      </QuestionCard>
      <p role="alert" className="font-medium text-destructive">
        {problem}
      </p>
      {(result || problem) && (
        <Button className="justify-self-end" disabled={busy} onClick={next}>
          {last ? "Xong" : "Câu tiếp theo"}
        </Button>
      )}
    </div>
  );
}
