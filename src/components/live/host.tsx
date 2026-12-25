"use client";

import { XIcon } from "lucide-react";
import Link from "next/link";
import { use, useCallback, useEffect, useEffectEvent, useState } from "react";
import { renderSVG } from "uqr";
import { LoadError } from "@/components/bank/load-error";
import { AnswerReview, Explanation } from "@/components/exam/answer-review";
import { QuestionCard, SharedPrompt } from "@/components/exam/question";
import { textLink } from "@/components/manage/fields";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useLive } from "@/hooks/use-live";
import { api, errorText, isLocked } from "@/lib/api";
import type { Room } from "@/lib/live";
import { examUrl } from "@/lib/manage";
import { Clock, Ranking, Ready } from "./shared";

export function Host({ params }: Pick<PageProps<"/bai-kiem-tra/[id]/truc-tiep">, "params">) {
  const { id } = use(params);
  return <LiveHost key={id} id={id} />;
}

const read = (data: Room) => data.room;
const noEntry = { answer: null, marked: false };
const ignore = () => {};

/** Màn hình của giáo viên, thường được chiếu lên cho cả lớp, nên không hiện gì về đáp án trước khi hết giờ. */
function LiveHost({ id }: { id: string }) {
  const exam = `/bai-kiem-tra/${encodeURIComponent(id)}`;
  const path = `/manage/exams/${encodeURIComponent(id)}/live`;
  const load = useCallback(() => api<Room>(path), [path]);
  const { data, error, endsAt, refresh } = useLive(load, read);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const room = data?.room;
  const position = room?.position ?? 0;

  async function act(action: "" | "/next" | "/close" | "/end") {
    setBusy(true);
    setProblem("");
    try {
      await api(path + action, { method: "POST", body: { position } });
    } catch (error) {
      setProblem(errorText(error));
    }
    refresh();
    setBusy(false);
  }

  // Mọi người đã chốt thì không cần chờ hết giờ.
  const everybody = room?.phase === "question" && !!room.players && room.answered >= room.players;
  const closeEarly = useEffectEvent(() => {
    api(`${path}/close`, { method: "POST", body: { position } }).then(refresh, ignore); // lỗi thì chờ hết giờ
  });
  useEffect(() => {
    if (everybody) closeEarly();
  }, [everybody, position]);

  if (!data)
    return (
      <main className="px-4 py-12">
        {error ? (
          <LoadError error={error} reload={refresh} />
        ) : (
          <p role="status" className="loading text-center text-muted-foreground">
            Đang mở phòng thi…
          </p>
        )}
      </main>
    );

  const running = room && room.phase !== "ended";
  const last = !!room && room.position >= room.total;
  const question = room?.question;
  const group = room?.groups?.find((g) => g.id === question?.groupId);
  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="flex min-h-16 flex-wrap items-center gap-3 px-2 py-2.5 sm:gap-6 sm:px-5">
          <Link href={exam} aria-label="Về trang của bài" className={buttonVariants({ variant: "ghost", size: "icon" })}>
            <XIcon className="size-6" />
          </Link>
          <p className="min-w-0 flex-1 truncate font-semibold">{data.title}</p>
          {room?.phase === "question" && (
            <>
              <p className="text-right">
                <span className="block text-[13px] leading-tight">Đã chốt</span>
                <b className="block text-[19px] leading-tight tabular-nums">
                  {room.answered}/{room.players}
                </b>
              </p>
              <Clock endsAt={endsAt} />
            </>
          )}
          {running && (
            <End
              started={position > 0}
              left={room.total - position}
              busy={busy}
              onEnd={() => act("/end")}
            />
          )}
        </div>
        {!!error && (
          <p role="alert" className="border-t bg-notice px-5 py-3 font-semibold">
            {errorText(error)} Trang đang tự kết nối lại.
          </p>
        )}
      </header>
      <main className="mx-auto grid max-w-240 grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-24">
        {!running && (
          <section className="rounded-[18px] border bg-card p-4.5 text-center sm:p-5.5">
            <h1 className="text-2xl font-bold">{room ? "Buổi thi đã kết thúc" : "Phòng thi chưa mở"}</h1>
            <p className="mx-auto mt-1 mb-4 max-w-140 text-muted-foreground">
              {!data.live
                ? "Bài này đang để học sinh tự thi. Chọn “Cả lớp thi cùng lúc” trong thiết lập của bài để mở phòng."
                : room
                  ? "Mỗi người chỉ thi bài này một lần, nên phòng mới dành cho lớp khác hoặc người chưa thi."
                  : "Mở phòng rồi học sinh mới vào được bằng mã hoặc liên kết của bài."}
            </p>
            {data.live && (
              <Button disabled={busy} onClick={() => act("")}>
                {busy ? "Đang mở…" : room ? "Mở phòng mới" : "Mở phòng"}
              </Button>
            )}
            {room && (
              <p className="mt-4">
                <Link href={`${exam}?muc=thong-ke`} className={textLink}>
                  Xem thống kê của bài
                </Link>
              </p>
            )}
          </section>
        )}
        {room?.phase === "lobby" && <Lobby code={data.code} names={room.names ?? []} />}
        {room?.phase === "ready" && <Ready position={position} total={room.total} endsAt={endsAt} />}
        {question && (
          <>
            <p className="font-semibold text-muted-foreground">
              Câu {position} trên {room.total}
              {room.phase === "answer" && `. ${room.scored} trên ${room.players} người có điểm ở câu này.`}
            </p>
            {group && <SharedPrompt group={group} label="Phần dùng chung" />}
            <QuestionCard
              key={position}
              question={question}
              entry={noEntry}
              onEntry={ignore}
              disabled
              markable={false}
            >
              {isLocked(question) && (
                <div className="mt-4.5 border-t pt-4">
                  <AnswerReview question={question} who="" />
                  <Explanation question={question} />
                </div>
              )}
            </QuestionCard>
          </>
        )}
        {!!room?.ranking?.length && <Ranking ranking={room.ranking} final={room.phase === "ended"} />}
        <p role="alert" className="text-center font-medium text-destructive">
          {problem}
        </p>
        {room?.phase === "lobby" && (
          <Button className="justify-self-center" disabled={busy || !room.players} onClick={() => act("/next")}>
            {room.players ? "Bắt đầu" : "Chờ học sinh vào phòng"}
          </Button>
        )}
        {room?.phase === "question" && (
          <Button variant="secondary" className="justify-self-end" disabled={busy} onClick={() => act("/close")}>
            Đóng câu sớm
          </Button>
        )}
        {room?.phase === "answer" && (
          <Button className="justify-self-end" disabled={busy} onClick={() => act(last ? "/end" : "/next")}>
            {last ? "Kết thúc và xem bảng xếp hạng" : "Câu tiếp theo"}
          </Button>
        )}
      </main>
    </>
  );
}

function Lobby({ code, names }: { code: string; names: string[] }) {
  const url = examUrl(code);
  return (
    <div className="grid items-start gap-4 md:grid-cols-2">
      <section className="rounded-[18px] border bg-card p-4.5 text-center sm:p-5.5">
        <h1 className="text-xl font-bold">Vào phòng thi</h1>
        {/* Luôn là nét đen trên nền trắng, kể cả ở giao diện tối. */}
        {/* eslint-disable-next-line @next/next/no-img-element -- ảnh vẽ tại chỗ */}
        <img
          src={`data:image/svg+xml,${encodeURIComponent(renderSVG(url, { border: 4 }))}`}
          alt={`Mã QR mở ${url}`}
          className="mx-auto my-3 aspect-square w-full max-w-80 rounded-xl"
        />
        <p className="text-2xl font-bold tracking-wide">{code}</p>
        <p className="text-muted-foreground">Quét mã QR, hoặc nhập mã bài ở trang chủ.</p>
      </section>
      <section className="rounded-[18px] border bg-card p-4.5 sm:p-5.5">
        <h2 role="status" className="text-xl font-bold">
          {names.length} người trong phòng
        </h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {names.map((name, i) => (
            <li key={i} className="rounded-full bg-secondary px-3.5 py-1.5 font-medium wrap-anywhere">
              {name}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function End({ started, left, busy, onEnd }: { started: boolean; left: number; busy: boolean; onEnd: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" />}>{started ? "Kết thúc" : "Hủy phòng"}</DialogTrigger>
      <DialogContent className="p-5.5 text-base sm:max-w-120">
        <DialogTitle className="text-xl font-bold">{started ? "Kết thúc buổi thi?" : "Hủy phòng thi?"}</DialogTitle>
        <DialogDescription className="text-base text-foreground">
          {started
            ? `Bài của mọi người được nộp ngay${left ? `, ${left} câu chưa mở không có điểm` : ""}. Không mở lại buổi thi này được.`
            : "Mọi người ra khỏi phòng. Chưa ai mất lượt thi, và bạn mở phòng khác lúc nào cũng được."}
        </DialogDescription>
        <Button
          disabled={busy}
          onClick={() => {
            setOpen(false);
            onEnd();
          }}
        >
          {started ? "Kết thúc và nộp bài" : "Hủy phòng"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
