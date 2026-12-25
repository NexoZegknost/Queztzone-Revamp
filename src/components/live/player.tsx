"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useCallback, useEffect, useEffectEvent, useState } from "react";
import { Feedback, QuestionCard, SharedPrompt } from "@/components/exam/question";
import { Button, buttonVariants } from "@/components/ui/button";
import { useLive } from "@/hooks/use-live";
import { missing } from "@/lib/answer";
import { type Answer, api, errorCode, errorText, examPath } from "@/lib/api";
import type { Entry } from "@/lib/attempt-session";
import { mergeLive, type PlayerLive } from "@/lib/live";
import { forgetAttempt } from "@/lib/storage";
import { Clock, Ranking, Ready } from "./shared";

export function Player({ params }: Pick<PageProps<"/bai/[code]/truc-tiep">, "params">) {
  const { code } = use(params);
  return <LivePlayer key={code} code={code} />;
}

const read = (data: PlayerLive) => data;

function LivePlayer({ code }: { code: string }) {
  const router = useRouter();
  const path = `${examPath(code)}/live`;
  const load = useCallback(
    async (old: PlayerLive | undefined) => mergeLive(old, await api<PlayerLive>(`${path}?seen=${old?.version ?? ""}`)),
    [path],
  );
  const { data: live, error, endsAt, refresh } = useLive(load, read);
  const gone = !!error && ["no_attempt", "not_found"].includes(errorCode(error));

  useEffect(() => {
    if (gone || live?.phase === "ended") forgetAttempt(code);
    if (gone) router.replace(`/bai/${code}`); // giáo viên đã hủy phòng, hoặc chưa vào phòng
  }, [gone, live?.phase, code, router]);

  if (!live || gone)
    return (
      <main className="px-4 py-12 text-center">
        <p role="status" className="loading text-muted-foreground">
          {error && !gone ? errorText(error) : "Đang vào phòng…"}
        </p>
      </main>
    );

  const { phase, position, total, question } = live;
  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="flex min-h-16 items-center gap-4 px-4 py-2.5 sm:px-5">
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{live.title}</p>
            <p className="truncate text-sm text-muted-foreground">{live.learnerName}</p>
          </div>
          {phase === "question" && <Clock endsAt={endsAt} />}
        </div>
        {!!error && (
          <p role="alert" className="border-t bg-notice px-5 py-3 font-semibold">
            {errorText(error)} Trang đang tự kết nối lại.
          </p>
        )}
      </header>
      <main className="mx-auto grid max-w-210 grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-24">
        {phase === "lobby" && (
          <div role="status" className="grid min-h-[50dvh] place-content-center gap-2 text-center">
            <h1 className="text-2xl font-bold">Bạn đã vào phòng</h1>
            <p className="loading text-muted-foreground">
              {live.players} người đang chờ. Giữ trang này mở, câu đầu tiên hiện ra khi giáo viên bắt đầu.
            </p>
          </div>
        )}
        {phase === "ready" && <Ready position={position} total={total} endsAt={endsAt} />}
        {question && (
          <LiveQuestion key={position} path={path} live={live} question={question} endsAt={endsAt} refresh={refresh} />
        )}
        {live.ranking && <Ranking ranking={live.ranking} final={phase === "ended"} />}
        {phase === "answer" && (
          <p role="status" className="text-center text-muted-foreground">
            {position < total ? "Chờ giáo viên mở câu tiếp theo." : "Đó là câu cuối. Chờ giáo viên kết thúc."}
          </p>
        )}
        {phase === "ended" && (
          <Link href={`/bai/${code}/ket-qua`} className={buttonVariants({ className: "justify-self-center" })}>
            Xem kết quả và lời giải
          </Link>
        )}
      </main>
    </>
  );
}

function LiveQuestion({
  path,
  live,
  question,
  endsAt,
  refresh,
}: {
  path: string;
  live: PlayerLive;
  question: NonNullable<PlayerLive["question"]>;
  endsAt: number;
  refresh: () => void;
}) {
  const { phase, position, total } = live;
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [sending, setSending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState("");
  const locked = saved || live.locked;
  const open = phase === "question" && !locked;
  const group = live.groups?.find((g) => g.id === question.groupId);
  const onEntry = useCallback((_: number, change: Partial<Entry>) => {
    if (change.answer !== undefined) setAnswer(change.answer);
  }, []);

  async function send() {
    if (!open || sending || missing(question, answer) === "Chưa trả lời") return;
    setSending(true);
    setProblem("");
    try {
      const done = await api<{ saved: boolean }>(`${path}/answer`, { method: "POST", body: { position, answer } });
      setSaved(done.saved);
      if (!done.saved) setProblem("Đã hết giờ nên câu trả lời không được ghi.");
    } catch (error) {
      setProblem(errorText(error));
      if (errorCode(error) === "submitted") refresh();
    }
    setSending(false);
  }

  // Hết giờ thì chốt câu trả lời đang chọn. Server còn nhận thêm 2 giây.
  const timeUp = useEffectEvent(() => void send());
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(timeUp, Math.max(0, endsAt - Date.now()));
    return () => clearTimeout(timer);
  }, [open, endsAt]);

  return (
    <>
      <p className="font-semibold text-muted-foreground">
        Câu {position} trên {total}
      </p>
      {group && <SharedPrompt group={group} label="Phần dùng chung" />}
      <QuestionCard
        question={question}
        entry={{ answer: question.answer ?? answer, marked: false }}
        onEntry={onEntry}
        disabled={!open || sending}
        markable={false}
      >
        <Feedback question={question}>
          {locked ? (
            <p role="status" className="font-semibold">
              Đã chốt câu trả lời. Đáp án hiện ra khi hết giờ.
            </p>
          ) : (
            <Button disabled={sending || missing(question, answer) === "Chưa trả lời"} onClick={send}>
              {sending ? "Đang chốt…" : "Chốt câu trả lời"}
            </Button>
          )}
        </Feedback>
      </QuestionCard>
      <p role="alert" className="font-medium text-destructive">
        {phase === "question" && problem}
      </p>
    </>
  );
}
