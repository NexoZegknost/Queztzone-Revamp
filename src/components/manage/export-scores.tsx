"use client";

import { DownloadIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api, errorText } from "@/lib/api";
import type { ListedAttempt } from "@/lib/manage";
import type { ExamStats } from "@/lib/stats";

/** Tải mọi lượt làm rồi tạo file .xlsx ngay trong trình duyệt. */
export function ExportScores({ id, title }: { id: string; title: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    setBusy(true);
    setError("");
    try {
      const path = `/manage/exams/${id}`;
      const stats = await api<ExamStats>(`${path}/statistics`);
      const attempts = new Map<string, ListedAttempt>();
      for (let offset = 0, total = 1; offset < total; ) {
        const page = await api<{ attempts: ListedAttempt[]; total: number }>(`${path}/attempts?offset=${offset}`);
        for (const a of page.attempts) attempts.set(a.id, a);
        if (!page.attempts.length) break;
        offset += page.attempts.length;
        total = page.total;
      }
      const { scoresWorkbook } = await import("@/lib/scores-xlsx");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(
        new Blob([scoresWorkbook([...attempts.values()], stats) as Uint8Array<ArrayBuffer>], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
      );
      link.download = `Bảng điểm ${title.replace(/[\\/:*?"<>|\n]/g, " ").trim()}.xlsx`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    } catch (error) {
      setError(errorText(error));
    }
    setBusy(false);
  }
  return (
    <>
      <Button variant="secondary" className="min-h-12" disabled={busy} onClick={save}>
        <DownloadIcon aria-hidden />
        {busy ? "Đang tạo file…" : "Xuất Excel"}
      </Button>
      {error && (
        <p role="alert" className="basis-full font-medium text-destructive">
          {error}
        </p>
      )}
    </>
  );
}
