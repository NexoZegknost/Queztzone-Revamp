"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api, errorText } from "@/lib/api";

/** Góp ý cho giáo viên, về cả bài hoặc một câu. path là đường dẫn API của lượt làm. */
export function FeedbackForm({ path, questionCount }: { path: string; questionCount: number }) {
  const [position, setPosition] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<{ text: string; bad?: boolean }>();
  const [busy, setBusy] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!message.trim()) return setStatus({ text: "Nhập nội dung góp ý.", bad: true });
    setBusy(true);
    setStatus(undefined);
    try {
      await api(`${path}/feedback`, { method: "POST", body: { position: position ? Number(position) : null, message } });
      setMessage("");
      setStatus({ text: "Đã gửi góp ý cho giáo viên." });
    } catch (error) {
      setStatus({ text: errorText(error), bad: true });
    }
    setBusy(false);
  }

  return (
    <form onSubmit={send} className="mt-8 space-y-4 rounded-[18px] border bg-card p-4.5 sm:p-5.5">
      <div>
        <h2 className="text-[22px] font-bold">Góp ý cho giáo viên</h2>
        <p className="text-muted-foreground">Giáo viên thấy họ tên của bạn cùng góp ý.</p>
      </div>
      <label className="block">
        <span className="mb-1.5 block font-semibold">Góp ý về</span>
        <NativeSelect value={position} onChange={(e) => setPosition(e.target.value)} className="max-w-60">
          <option value="">Cả bài</option>
          {Array.from({ length: questionCount }, (_, i) => (
            <option key={i} value={i + 1}>
              Câu {i + 1}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="block">
        <span className="mb-1.5 block font-semibold">Nội dung</span>
        <Textarea
          value={message}
          maxLength={2000}
          onChange={(e) => {
            setMessage(e.target.value);
            setStatus(undefined);
          }}
          className="min-h-28"
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy}>
          Gửi góp ý
        </Button>
        <p role="status" className={`font-medium ${status?.bad ? "text-destructive" : "text-success"}`}>
          {status?.text}
        </p>
      </div>
    </form>
  );
}
