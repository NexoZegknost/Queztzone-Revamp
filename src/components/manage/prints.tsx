"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { LoadError } from "@/components/bank/load-error";
import { Button, buttonVariants } from "@/components/ui/button";
import { useApi } from "@/hooks/use-api";
import { api, errorText } from "@/lib/api";
import { dateTime } from "@/lib/format";
import type { ListedPrint } from "@/lib/print";
import { card, NumberField, Toggle } from "./fields";

/** Tạo đề giấy nhiều mã và mở lại các bộ đã tạo. */
export function Prints({ id }: { id: string }) {
  const router = useRouter();
  const { data, error, reload } = useApi<{ prints: ListedPrint[] }>(`/manage/exams/${id}/prints`);
  const [versions, setVersions] = useState<number | null>(4);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <p className="loading text-muted-foreground">Đang tải các bộ đề in…</p>;

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!versions || !Number.isInteger(versions) || versions > 24) return setFailure("Nhập số mã đề từ 1 đến 24.");
    if (versions > 1 && !shuffleQuestions && !shuffleOptions)
      return setFailure("Chọn ít nhất một cách trộn, nếu không các mã đề giống hệt nhau.");
    setBusy(true);
    setFailure("");
    try {
      const made = await api<{ id: string }>(`/manage/exams/${id}/prints`, {
        method: "POST",
        body: { versions, shuffleQuestions, shuffleOptions },
      });
      router.push(`/bai-kiem-tra/${id}/in/${made.id}`);
    } catch (error) {
      setFailure(errorText(error));
      setBusy(false);
    }
  }

  async function remove(print: ListedPrint) {
    if (!confirm(`Xóa bộ đề ${codes(print)}? Đáp án của các mã đề này cũng mất.`)) return;
    setBusy(true);
    setFailure("");
    try {
      await api(`/manage/prints/${print.id}`, { method: "DELETE" });
      reload();
    } catch (error) {
      setFailure(errorText(error));
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <form onSubmit={create} className={card}>
        <h2 className="text-xl font-bold">Tạo bộ đề in</h2>
        <p className="mt-1 mb-4 text-muted-foreground">
          Các mã đề có cùng câu hỏi, chỉ khác thứ tự. Thứ tự các phần trong gói và các nhóm câu được giữ nguyên.
        </p>
        <div className="max-w-60">
          <NumberField label="Số mã đề" hint="Từ 1 đến 24" value={versions} onChange={setVersions} required />
        </div>
        <div className="my-2">
          <Toggle label="Trộn câu hỏi" checked={shuffleQuestions} onChange={setShuffleQuestions} />
          <Toggle
            label="Trộn đáp án"
            hint="Câu được đặt giữ nguyên thứ tự đáp án thì không trộn"
            checked={shuffleOptions}
            onChange={setShuffleOptions}
          />
        </div>
        {failure && (
          <p role="alert" className="mb-3 font-medium text-destructive">
            {failure}
          </p>
        )}
        <Button type="submit" disabled={busy}>
          Tạo đề
        </Button>
      </form>
      {data.prints.length > 0 && (
        <section className={card}>
          <h2 className="text-xl font-bold">Các bộ đã tạo</h2>
          <p className="mt-1 mb-2 text-muted-foreground">
            Mỗi bộ giữ nguyên câu hỏi và đáp án lúc tạo, dù sau đó bạn sửa câu trong ngân hàng.
          </p>
          <ul className="divide-y">
            {data.prints.map((print) => (
              <li key={print.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                <div>
                  <b>Mã đề {codes(print)}</b>
                  <p className="text-sm text-muted-foreground">
                    {print.questionCount} câu, tạo lúc {dateTime(print.createdAt)}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Link href={`/bai-kiem-tra/${id}/in/${print.id}`} className={buttonVariants({ variant: "outline" })}>
                    Xem và in
                  </Link>
                  <Button variant="ghost" className="text-destructive" disabled={busy} onClick={() => remove(print)}>
                    Xóa
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const codes = ({ codes }: ListedPrint) => (codes.length > 1 ? `${codes[0]} đến ${codes.at(-1)}` : codes[0]);
