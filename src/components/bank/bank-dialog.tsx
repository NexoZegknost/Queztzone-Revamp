"use client";

import { ArrowDownIcon, ArrowUpIcon, XIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, errorText } from "@/lib/api";
import type { Bank } from "@/lib/bank";
import { newId } from "@/lib/storage";

type Row = { id?: string; key: string; title: string };

/** Tạo ngân hàng, hoặc sửa tên và danh sách chương. */
export function BankForm({ bank, onSaved }: { bank?: Bank; onSaved: (id: string) => void }) {
  const [title, setTitle] = useState(bank?.title ?? "");
  const [rows, setRows] = useState<Row[]>(bank?.chapters.map((c) => ({ ...c, key: c.id })) ?? []);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const move = (from: number, to: number) => {
    const next = [...rows];
    next.splice(to, 0, ...next.splice(from, 1));
    setRows(next);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const id = bank?.id ?? (await api<{ id: string }>("/banks", { method: "POST", body: { title } })).id;
      const kept = rows.filter((row) => row.id || row.title.trim());
      if (bank)
        await api(`/banks/${id}`, {
          method: "PUT",
          body: {
            title,
            chapters: kept.map(({ id, title }) => ({ id, title })),
            removed: bank.chapters.filter((c) => !rows.some((row) => row.id === c.id)).map((c) => c.id),
          },
        });
      onSaved(id);
    } catch (error) {
      setError(errorText(error));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block">
        <span className="mb-1.5 block font-semibold">Tên ngân hàng</span>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ví dụ: Toán 12" required maxLength={200} />
      </label>
      {bank && (
        <fieldset>
          <legend className="font-semibold">Các chương</legend>
          <p className="mb-2 text-sm text-muted-foreground">Xóa chương không xóa câu hỏi, các câu trở thành chưa xếp chương.</p>
          <ul className="space-y-2">
            {rows.map((row, i) => (
              <li key={row.key} className="flex items-center">
                <Input
                  aria-label={`Tên chương ${i + 1}`}
                  value={row.title}
                  autoFocus={!row.id}
                  maxLength={200}
                  onChange={(e) => setRows(rows.map((r) => (r === row ? { ...r, title: e.target.value } : r)))}
                />
                <Button variant="ghost" size="icon" aria-label={`Đưa chương ${i + 1} lên`} disabled={!i} onClick={() => move(i, i - 1)}>
                  <ArrowUpIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Đưa chương ${i + 1} xuống`}
                  disabled={i === rows.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  <ArrowDownIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Xóa chương ${i + 1}`}
                  onClick={() => setRows(rows.filter((r) => r !== row))}
                  className="text-destructive"
                >
                  <XIcon />
                </Button>
              </li>
            ))}
          </ul>
          <Button
            variant="outline"
            className="mt-2"
            onClick={() => setRows([...rows, { key: newId(), title: "" }])}
          >
            Thêm chương
          </Button>
        </fieldset>
      )}
      {error && (
        <p role="alert" className="font-medium text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        {bank ? "Lưu" : "Tạo ngân hàng"}
      </Button>
    </form>
  );
}

export const BankFormTitle = ({ bank }: { bank?: Bank }) => (
  <DialogTitle className="flex min-h-7 items-center pr-12 text-lg font-bold">
    {bank ? "Sửa tên và chương" : "Tạo ngân hàng mới"}
  </DialogTitle>
);
