"use client";

import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/use-api";
import { errorText, examPath } from "@/lib/api";
import { duration, points } from "@/lib/format";

type Ranked = { place: number; learnerName: string; score: number; durationSeconds: number; mine: boolean };

/** Bảng xếp hạng đấu trường: 100 người đầu và người đang xem. */
export function Leaderboard({ code }: { code: string }) {
  const { data, error, reload } = useApi<{ attempts: Ranked[]; total: number }>(`${examPath(code)}/leaderboard`);
  return (
    <section className="mb-8 rounded-[18px] border bg-card p-4.5 sm:p-5.5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[22px] font-bold">Bảng xếp hạng</h2>
        <Button variant="secondary" onClick={reload}>
          Tải lại
        </Button>
      </div>
      {error ? (
        <p role="alert">{errorText(error)}</p>
      ) : !data ? (
        <p className="loading text-muted-foreground">Đang tải bảng xếp hạng…</p>
      ) : !data.total ? (
        <p className="text-muted-foreground">Chưa có ai làm xong.</p>
      ) : (
        <>
          <table className="w-full text-left tabular-nums">
            <thead className="border-b text-sm text-muted-foreground">
              <tr>
                <th className="w-14 px-2 py-2 font-medium">Hạng</th>
                <th className="px-2 py-2 font-medium">Họ tên</th>
                <th className="px-2 py-2 text-right font-medium">Thời gian</th>
                <th className="px-2 py-2 text-right font-medium">Điểm</th>
              </tr>
            </thead>
            <tbody>
              {data.attempts.map((a, i) => (
                <tr key={i} className={a.mine ? "bg-accent font-semibold" : "border-b last:border-0"}>
                  <td className="px-2 py-2.5 font-bold">{a.place}</td>
                  <td className="px-2 py-2.5 wrap-anywhere">
                    {a.learnerName}
                    {a.mine && " (bạn)"}
                  </td>
                  <td className="px-2 py-2.5 text-right">{duration(a.durationSeconds)}</td>
                  <td className="px-2 py-2.5 text-right font-bold">{points(a.score)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm text-muted-foreground">
            {data.total} người đã làm xong. Bằng điểm thì ai trả lời nhanh hơn đứng trước. Thời gian chỉ tính lúc trả lời,
            không tính lúc đọc lời giải.
          </p>
        </>
      )}
    </section>
  );
}
