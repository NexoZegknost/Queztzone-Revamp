"use client";

import Link from "next/link";
import { useState } from "react";
import { LoadError } from "@/components/bank/load-error";
import { Content } from "@/components/content";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { usePages } from "@/hooks/use-pages";
import { api, errorText } from "@/lib/api";
import { dateTime, points } from "@/lib/format";
import type { ListedEssay } from "@/lib/manage";
import { card, NumberField, textLink, useUnsaved } from "./fields";

/** Chấm tự luận. Các bài của cùng một câu đứng liền nhau để chấm cho đều tay. */
export function Essays({ id }: { id: string }) {
  const [graded, setGraded] = useState(false);
  return (
    <>
      <div role="group" aria-label="Lọc bài tự luận" className="mb-4 flex flex-wrap gap-2">
        {[false, true].map((value) => (
          <Button
            key={String(value)}
            variant="outline"
            aria-pressed={graded === value}
            onClick={() => setGraded(value)}
            className="font-medium aria-pressed:border-ring aria-pressed:bg-accent"
          >
            {value ? "Đã chấm" : "Chờ chấm"}
          </Button>
        ))}
      </div>
      <List key={String(graded)} id={id} graded={graded} />
    </>
  );
}

function List({ id, graded }: { id: string; graded: boolean }) {
  const { items, total, error, reload, more } = usePages<"essays", ListedEssay>(
    `/manage/exams/${id}/essays?graded=${graded}`,
    "essays",
  );
  if (error) return <LoadError error={error} reload={reload} />;
  if (!items) return <p className="loading text-muted-foreground">Đang tải bài tự luận…</p>;
  if (!items.length)
    return (
      <p className="text-muted-foreground">
        {graded ? "Chưa có bài tự luận nào được chấm." : "Không có bài tự luận nào chờ chấm."}
      </p>
    );
  return (
    <>
      <p className="mb-4 text-muted-foreground">
        {graded
          ? `${total} bài đã chấm. Sửa điểm thì điểm của lượt làm được tính lại ngay, nhưng không gửi lại email điểm.`
          : `${total} bài chờ chấm. Lượt làm chỉ có điểm khi mọi câu tự luận của nó đã được chấm. Câu bỏ trống tự tính 0 điểm.`}
      </p>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-3.5">
        {items.map((essay, i) => (
          <li key={essay.id}>
            {items[i - 1]?.number !== essay.number && <Prompt essay={essay} />}
            <Essay essay={essay} />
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

function Prompt({ essay }: { essay: ListedEssay }) {
  return (
    <div className="mt-3 mb-3.5">
      <h2 className="text-xl font-bold">
        Câu{" "}
        <Link href={`/ngan-hang/cau/${essay.number}`} className={textLink}>
          #{essay.number}
        </Link>
      </h2>
      {essay.groupPrompt && <Content text={essay.groupPrompt} className="mt-2" />}
      <Content text={essay.prompt} className="mt-2 font-semibold" />
      {essay.explanation.trim() && (
        <details className="mt-2">
          <summary className="cursor-pointer font-semibold outline-ring focus-visible:outline-2">Lời giải mẫu</summary>
          <Content text={essay.explanation} className="mt-2 rounded-[14px] bg-accent p-4" />
        </details>
      )}
    </div>
  );
}

function Essay({ essay }: { essay: ListedEssay }) {
  const [saved, setSaved] = useState({ score: essay.score, comment: essay.comment });
  const [score, setScore] = useState(essay.score);
  const [comment, setComment] = useState(essay.comment);
  const [message, setMessage] = useState<{ text: string; bad?: boolean }>();
  const [busy, setBusy] = useState(false);
  const dirty = score !== saved.score || comment !== saved.comment;
  useUnsaved(dirty);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(undefined);
    try {
      const { ungraded } = await api<{ ungraded: number }>(
        `/manage/attempts/${essay.attemptId}/essays/${essay.position}`,
        { method: "PUT", body: { score, comment } },
      );
      setSaved({ score, comment });
      setMessage({
        text: ungraded
          ? `Đã lưu. Lượt làm này còn ${ungraded} câu tự luận chờ chấm.`
          : "Đã lưu. Lượt làm này đã chấm xong và có điểm.",
      });
    } catch (error) {
      setMessage({ text: errorText(error), bad: true });
    }
    setBusy(false);
  }

  return (
    <form onSubmit={save} className={card} aria-label={`Bài của ${essay.learnerName}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h3 className="font-bold wrap-anywhere">{essay.learnerName}</h3>
          <p className="text-sm wrap-anywhere text-muted-foreground">
            {essay.email ?? "Khách"}, nộp lúc {dateTime(essay.submittedAt)}
          </p>
        </div>
        {saved.score !== null && (
          <span className="rounded-[10px] bg-success-muted px-3 py-1 text-sm font-semibold">
            Đã chấm {points(saved.score)}/{points(essay.points)}
          </span>
        )}
      </div>
      <p className="mt-3 rounded-lg bg-secondary px-3.5 py-2.5 whitespace-pre-wrap wrap-anywhere">{essay.essay}</p>
      <div className="mt-4 flex flex-wrap items-start gap-4">
        <div className="w-40">
          <NumberField
            label={`Điểm, tối đa ${points(essay.points)}`}
            value={score}
            onChange={setScore}
            step="any"
            max={essay.points}
            required
          />
        </div>
        <label className="block min-w-0 flex-[1_1_260px]">
          <span className="mb-1.5 block font-semibold">Nhận xét (không bắt buộc)</span>
          <Textarea
            rows={1}
            maxLength={2000}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder="Học sinh thấy nhận xét khi được xem đáp án"
          />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy || !dirty || score === null}>
          Lưu điểm
        </Button>
        <p role="status" className={message?.bad ? "font-medium text-destructive" : "text-muted-foreground"}>
          {message?.text}
        </p>
      </div>
    </form>
  );
}
