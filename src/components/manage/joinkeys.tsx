"use client";

import { useState, type FormEvent } from "react";
import { LoadError } from "@/components/bank/load-error";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/use-api";
import { api, errorText } from "@/lib/api";
import { dateTime } from "@/lib/format";
import type { Joinkey, OwnExam } from "@/lib/manage";
import { card, NumberField } from "./fields";
import { CopyButton } from "./share";

export function Joinkeys({ id, exam }: { id: string; exam: OwnExam }) {
  const { data, error, reload } = useApi<{ joinkeys: Joinkey[] }>(`/manage/exams/${id}/joinkeys`);
  const [count, setCount] = useState<number | null>(30);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <p className="loading text-muted-foreground">Đang tải mã làm bài…</p>;
  const unused = data.joinkeys.filter((k) => !k.usedAt && !k.sentTo);
  const sent = data.joinkeys.filter((k) => !k.usedAt && k.sentTo);
  const used = data.joinkeys.filter((k) => k.usedAt);

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFailure("");
    try {
      await api(`/manage/exams/${id}/joinkeys`, { method: "POST", body: { count } });
      reload();
    } catch (error) {
      setFailure(errorText(error));
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      {!exam.requireJoinkey && (
        <p className="rounded-[14px] bg-accent px-3.5 py-2.5">
          Bài chưa bật “Cần mã làm bài riêng cho mỗi lần làm” trong phần Ai được làm, nên các mã ở đây chưa có tác dụng.
        </p>
      )}
      <form onSubmit={create} className={card}>
        <p className="mb-4 text-muted-foreground">Mỗi mã dùng cho một lần làm và thuộc về người đầu tiên dùng nó.</p>
        <div className="flex max-w-100 flex-wrap items-end gap-2.5">
          <NumberField label="Số mã cần tạo" value={count} onChange={setCount} required />
          <Button type="submit" disabled={busy} className="min-h-12">
            Tạo mã
          </Button>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Tối đa 500 mã mỗi lần.</p>
        {failure && (
          <p role="alert" className="mt-2 font-medium text-destructive">
            {failure}
          </p>
        )}
      </form>
      <section className={card}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="text-xl font-bold">Chưa dùng ({unused.length})</h2>
          {unused.length > 0 && <CopyButton text={unused.map((k) => k.code).join("\n")}>Sao chép tất cả</CopyButton>}
        </div>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2 font-semibold tracking-wide">
          {unused.map((k) => (
            <li key={k.code}>{k.code}</li>
          ))}
        </ul>
        {!unused.length && <p className="text-muted-foreground">Không còn mã nào.</p>}
      </section>
      {sent.length > 0 && (
        <section className={card}>
          <h2 className="mb-3 text-xl font-bold">Đã gửi trong thư mời, chưa dùng ({sent.length})</h2>
          <ul className="divide-y">
            {sent.map((k) => (
              <li key={k.code} className="flex flex-wrap gap-x-4 py-2">
                <b className="tracking-wide">{k.code}</b>
                <span className="min-w-0 wrap-anywhere">{k.sentTo}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {used.length > 0 && (
        <section className={card}>
          <h2 className="mb-3 text-xl font-bold">Đã dùng ({used.length})</h2>
          <ul className="divide-y">
            {used.map((k) => (
              <li key={k.code} className="flex flex-wrap gap-x-4 py-2">
                <b className="tracking-wide">{k.code}</b>
                <span className="min-w-0 wrap-anywhere">{k.usedBy ?? "Lượt làm đã xóa"}</span>
                <span className="text-muted-foreground">{dateTime(k.usedAt!)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
