"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { LoadError } from "@/components/bank/load-error";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, errorText } from "@/lib/api";
import { dateTime, duration, points } from "@/lib/format";
import type { ListedAttempt, OwnExam } from "@/lib/manage";
import { ExportScores } from "./export-scores";
import { card, NumberField } from "./fields";

const PAGE = 100;

export function Attempts({ id, exam }: { id: string; exam: OwnExam }) {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [pages, setPages] = useState(1);
  const [version, setVersion] = useState(0);
  const [list, setList] = useState<{ attempts: ListedAttempt[]; total: number }>();
  const [error, setError] = useState<unknown>();
  const [failure, setFailure] = useState("");
  const [extending, setExtending] = useState<ListedAttempt>();
  const reload = () => setVersion((n) => n + 1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(text.trim());
      setPages(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    let live = true;
    Promise.all(
      Array.from({ length: pages }, (_, i) =>
        api<{ attempts: ListedAttempt[]; total: number }>(
          `/manage/exams/${id}/attempts?q=${encodeURIComponent(query)}&offset=${i * PAGE}`,
        ),
      ),
    ).then(
      (parts) => {
        if (!live) return;
        setError(undefined);
        // Có lượt mới giữa hai lần tải thì một lượt có thể nằm ở cả hai trang.
        const unique = new Map(parts.flatMap((p) => p.attempts).map((a) => [a.id, a]));
        setList({ attempts: [...unique.values()], total: parts[0].total });
      },
      (error) => live && setError(error),
    );
    return () => {
      live = false;
    };
  }, [id, query, pages, version]);

  if (error) return <LoadError error={error} reload={reload} />;
  if (!list) return <p className="loading text-muted-foreground">Đang tải lượt làm…</p>;

  async function remove(a: ListedAttempt) {
    if (!confirm(`Xóa lượt làm của ${a.learnerName}? Bài làm và điểm mất hẳn.`)) return;
    setFailure("");
    try {
      await api(`/manage/attempts/${a.id}`, { method: "DELETE" });
    } catch (error) {
      setFailure(errorText(error));
    }
    reload();
  }

  return (
    <>
      {exam.showScore === "after_close" && (
        <p className="mb-4 rounded-[14px] bg-accent px-3.5 py-2.5">
          Người làm chưa thấy điểm cho tới khi bài đóng lúc {dateTime(exam.closesAt!)} và không còn ai đang làm.
        </p>
      )}
      {failure && (
        <p role="alert" className="mb-3 rounded-[14px] bg-destructive-muted px-4 py-3 font-medium text-destructive">
          {failure}
        </p>
      )}
      <div className="mb-4 flex flex-wrap gap-2.5">
        <Input
          type="search"
          aria-label="Tìm người làm"
          placeholder="Tìm theo tên hoặc email"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="flex-[1_1_230px]"
        />
        <Button variant="secondary" className="min-h-12" onClick={reload}>
          Tải lại
        </Button>
        {exam.attemptCount > 0 && <ExportScores id={id} title={exam.title} />}
      </div>
      {!list.attempts.length && (
        <p className="text-muted-foreground">{query ? "Không tìm thấy người làm nào." : "Chưa có lượt làm nào."}</p>
      )}
      <ul className="grid gap-3">
        {list.attempts.map((a) => (
          <li key={a.id} className={`${card} flex flex-wrap items-center gap-x-6 gap-y-3`}>
            <div className="min-w-0 flex-[2_1_220px]">
              <h2 className="font-bold wrap-anywhere">{a.learnerName}</h2>
              <p className="text-sm wrap-anywhere text-muted-foreground">{a.email ?? "Khách"}</p>
              {a.retry && <p className="text-sm font-medium">Luyện lại các câu sai</p>}
              <p className="text-sm text-muted-foreground">Bắt đầu lúc {dateTime(a.startedAt)}</p>
            </div>
            <div className="flex-[1_1_180px]">
              {a.submittedAt ? (
                <>
                  <p className="text-lg font-bold">
                    {a.score === null ? "Chờ chấm tự luận" : `${points(a.score)} / ${points(a.maxScore)}`}
                  </p>
                  <p className="text-sm text-muted-foreground">Làm trong {duration(a.durationSeconds!)}</p>
                </>
              ) : (
                <>
                  <p className="font-semibold">Đang làm</p>
                  <p className="text-sm text-muted-foreground">
                    Trả lời {a.answered}/{a.questionCount} câu
                    {a.secondsLeft !== null && `, còn ${duration(a.secondsLeft)}`}
                  </p>
                  {a.resumeCode && (
                    <p className="text-sm">
                      Mã làm tiếp: <b className="tracking-wide">{a.resumeCode}</b>
                    </p>
                  )}
                </>
              )}
              {a.extraMinutes > 0 && <p className="text-sm text-muted-foreground">Đã thêm {a.extraMinutes} phút</p>}
              {a.deviceConflicts > 0 && (
                <p className="text-sm font-medium text-destructive">
                  {a.deviceConflicts > 1 ? "Bị nộp bài vì mở trên thiết bị thứ hai" : "Đã mở trên thiết bị thứ hai 1 lần"}
                </p>
              )}
            </div>
            {a.submittedAt ? (
              <div className="flex gap-2">
                <Link
                  href={`/bai-kiem-tra/${id}?muc=luot-lam&luot=${a.id}`}
                  aria-label={`Xem bài làm của ${a.learnerName}`}
                  className={buttonVariants({ variant: "secondary" })}
                >
                  Xem bài làm
                </Link>
                <Button
                  variant="ghost"
                  className="text-destructive"
                  aria-label={`Xóa lượt làm của ${a.learnerName}`}
                  onClick={() => remove(a)}
                >
                  Xóa
                </Button>
              </div>
            ) : (
              a.secondsLeft !== null && (
                <Button variant="outline" aria-label={`Thêm giờ cho ${a.learnerName}`} onClick={() => setExtending(a)}>
                  Thêm giờ
                </Button>
              )
            )}
          </li>
        ))}
      </ul>
      {list.total > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span className="text-muted-foreground">
            {list.attempts.length < list.total ? `Đang hiện ${list.attempts.length} trong ${list.total} lượt` : `${list.total} lượt`}
          </span>
          {list.attempts.length < list.total && (
            <Button variant="ghost" onClick={() => setPages(pages + 1)}>
              Xem thêm
            </Button>
          )}
        </div>
      )}
      <Dialog open={!!extending} onOpenChange={(open) => !open && setExtending(undefined)}>
        <DialogContent className="text-base sm:max-w-110">
          {extending && (
            <ExtraTime
              attempt={extending}
              onDone={() => {
                setExtending(undefined);
                reload();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ExtraTime({ attempt, onDone }: { attempt: ListedAttempt; onDone: () => void }) {
  const [minutes, setMinutes] = useState<number | null>(5);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`/manage/attempts/${attempt.id}/extra-time`, { method: "POST", body: { minutes } });
      onDone();
    } catch (error) {
      setError(errorText(error));
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogTitle className="pr-12 text-lg font-bold">Thêm giờ cho {attempt.learnerName}</DialogTitle>
      <NumberField
        label="Số phút thêm"
        hint="Từ 1 đến 1.440 phút, kể cả khi vượt giờ đóng bài."
        value={minutes}
        onChange={setMinutes}
        required
      />
      {error && (
        <p role="alert" className="font-medium text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        Thêm giờ
      </Button>
    </form>
  );
}
