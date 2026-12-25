"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { LoadError } from "@/components/bank/load-error";
import { card } from "@/components/manage/fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useApi } from "@/hooks/use-api";
import { api, errorText } from "@/lib/api";
import type { ListedClass } from "@/lib/classes";

export function OwnClasses() {
  const { data, error, reload } = useApi<{ classes: ListedClass[] }>("/manage/classes");
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <p className="loading text-muted-foreground">Đang tải lớp học…</p>;
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px]/tight font-extrabold">Lớp học</h1>
        <CreateClass />
      </div>
      {!data.classes.length && (
        <p className="text-muted-foreground">
          Chưa có lớp nào. Tạo lớp rồi gửi mã cho học sinh, sau đó giao bài cho cả lớp cùng lúc.
        </p>
      )}
      <ul className="grid gap-4 sm:grid-cols-2">
        {data.classes.map((c) => (
          <li key={c.id} className={card}>
            <h2 className="text-lg font-bold wrap-anywhere">
              <Link href={`/lop-hoc/${c.id}`} className="outline-ring hover:underline focus-visible:outline-2">
                {c.title}
              </Link>
            </h2>
            <p className="text-muted-foreground">
              {c.memberCount} học sinh, {c.examCount} bài được giao.
            </p>
            <p className="text-muted-foreground">
              {c.open ? (
                <>
                  Mã lớp: <b className="tracking-wide text-foreground">{c.code}</b>
                </>
              ) : (
                "Đã ngừng nhận học sinh mới."
              )}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}

function CreateClass() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { id } = await api<{ id: string }>("/manage/classes", { method: "POST", body: { title } });
      setOpen(false);
      setTitle("");
      router.push(`/lop-hoc/${id}`);
    } catch (error) {
      setError(errorText(error));
    }
    setBusy(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>Tạo lớp</DialogTrigger>
      <DialogContent className="text-base">
        <DialogTitle className="flex min-h-7 items-center pr-12 text-lg font-bold">Tạo lớp mới</DialogTitle>
        <form onSubmit={submit} className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block font-semibold">Tên lớp</span>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Toán 12A1"
              required
              maxLength={200}
            />
          </label>
          {error && (
            <p role="alert" className="font-medium text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy}>
            Tạo lớp
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
