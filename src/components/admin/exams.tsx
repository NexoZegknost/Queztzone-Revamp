"use client";

import { useState, type FormEvent } from "react";
import { LoadError } from "@/components/bank/load-error";
import { Content } from "@/components/content";
import { card } from "@/components/manage/fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useApi } from "@/hooks/use-api";
import { usePages } from "@/hooks/use-pages";
import { api, errorText, type Mode } from "@/lib/api";
import { dateTime, modeNames } from "@/lib/format";
import { Failure, Filtered } from "./filtered";

type ReviewedExam = {
  id: string;
  title: string;
  code: string;
  mode: Mode;
  hiddenReason: string | null;
  owner: string;
  ownerAccount: string;
  createdAt: string;
  attemptCount: number;
};
type Review = ReviewedExam & {
  description: string;
  rules: string;
  questions: { number: number; groupPrompt: string | null; prompt: string; texts: string[]; explanation: string }[];
};

const FILTERS = { public: "Công khai", restricted: "Hạn chế", hidden: "Đã ẩn" };

export function Exams() {
  return (
    <Filtered filters={FILTERS} hint="Tìm theo tên bài, mã bài, giáo viên">
      {(show, query) => <List key={show} query={query} />}
    </Filtered>
  );
}

const hide = (id: string, hiddenReason: string | null) => api(`/admin/exams/${id}`, { method: "PUT", body: { hiddenReason } });

function List({ query }: { query: string }) {
  const { items, error, reload, more } = usePages<"exams", ReviewedExam>(`/admin/exams${query}`, "exams");
  const [open, setOpen] = useState<ReviewedExam>();
  const [failure, setFailure] = useState("");
  if (error) return <LoadError error={error} reload={reload} />;
  if (!items) return <p className="loading text-muted-foreground">Đang tải bài kiểm tra…</p>;

  async function unhide(exam: ReviewedExam) {
    if (!confirm(`Bỏ ẩn “${exam.title}”? Bài vẫn riêng tư cho tới khi giáo viên tự công bố lại.`)) return;
    setFailure("");
    try {
      await hide(exam.id, null);
      reload();
    } catch (error) {
      setFailure(errorText(error));
    }
  }

  return (
    <>
      <Failure>{failure}</Failure>
      {!items.length && <p className="text-muted-foreground">Không có bài nào.</p>}
      <ul className="grid gap-3">
        {items.map((e) => (
          <li key={e.id} className={card}>
            <h2 className="text-lg font-bold wrap-anywhere">{e.title}</h2>
            <p className="text-sm wrap-anywhere text-muted-foreground">
              {e.owner} ({e.ownerAccount}), {modeNames[e.mode].toLowerCase()}, mã {e.code}, tạo lúc {dateTime(e.createdAt)},{" "}
              {e.attemptCount} lượt làm
            </p>
            {e.hiddenReason && <p className="mt-2 wrap-anywhere">Lý do ẩn: {e.hiddenReason}</p>}
            <div className="mt-3 flex flex-wrap gap-2.5">
              <Button variant="outline" aria-label={`Xem nội dung ${e.title}`} onClick={() => setOpen(e)}>
                Xem nội dung
              </Button>
              {e.hiddenReason && (
                <Button variant="outline" aria-label={`Bỏ ẩn ${e.title}`} onClick={() => unhide(e)}>
                  Bỏ ẩn
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {more && (
        <Button variant="ghost" className="mt-4" onClick={more}>
          Xem thêm
        </Button>
      )}
      <Dialog open={!!open} onOpenChange={(on) => !on && setOpen(undefined)}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto text-base sm:max-w-180">
          <DialogTitle className="pr-12 text-xl font-bold wrap-anywhere">{open?.title}</DialogTitle>
          {open && (
            <ReviewExam
              id={open.id}
              onHidden={() => {
                setOpen(undefined);
                reload();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ReviewExam({ id, onHidden }: { id: string; onHidden: () => void }) {
  const { data: exam, error, reload } = useApi<Review>(`/admin/exams/${id}`);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  if (error) return <LoadError error={error} reload={reload} />;
  if (!exam) return <p className="loading text-muted-foreground">Đang tải nội dung…</p>;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFailure("");
    try {
      await hide(id, String(new FormData(event.currentTarget).get("reason")));
      onHidden();
    } catch (error) {
      setFailure(errorText(error));
      setBusy(false);
    }
  }

  return (
    <div className="min-w-0 space-y-5">
      {!exam.hiddenReason && (
        <form onSubmit={submit} className="space-y-3 rounded-[14px] border p-3.5">
          <label className="block">
            <span className="mb-1.5 block font-semibold">Lý do ẩn bài</span>
            <Textarea name="reason" required maxLength={500} rows={2} />
            <span className="mt-1 block text-sm text-muted-foreground">
              Giáo viên đọc được lý do này. Người đang làm dở vẫn làm tiếp và xem được kết quả.
            </span>
          </label>
          <Failure>{failure}</Failure>
          <Button type="submit" variant="destructive" disabled={busy}>
            Ẩn bài
          </Button>
        </form>
      )}
      {exam.description && <Content text={exam.description} />}
      {exam.rules && <Content text={exam.rules} />}
      <p className="font-semibold">{exam.questions.length} câu bài này có thể lấy</p>
      <ol className="space-y-5">
        {exam.questions.map((q, i) => (
          <li key={q.number} className="space-y-2 border-t pt-4">
            <p className="text-sm font-semibold text-muted-foreground">Câu #{q.number}</p>
            {q.groupPrompt && q.groupPrompt !== exam.questions[i - 1]?.groupPrompt && <Content text={q.groupPrompt} />}
            <Content text={q.prompt} />
            {q.texts.length > 0 && (
              <ul className="list-disc space-y-1 pl-6">
                {q.texts.map((text, j) => (
                  <li key={j}>
                    <Content text={text} />
                  </li>
                ))}
              </ul>
            )}
            {q.explanation && (
              <div>
                <p className="text-sm font-semibold">Lời giải</p>
                <Content text={q.explanation} />
              </div>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
