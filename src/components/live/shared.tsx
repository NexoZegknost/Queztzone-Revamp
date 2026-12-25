import { useEffect, useState } from "react";
import { points } from "@/lib/format";
import type { Ranked } from "@/lib/live";
import { cn } from "@/lib/utils";

export function useSecondsLeft(endsAt: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, []);
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

export function Clock({ endsAt }: { endsAt: number }) {
  const left = useSecondsLeft(endsAt);
  return (
    <p role="timer" className={cn("text-right", left <= 5 && "text-destructive")}>
      <span className="block text-[13px] leading-tight">Còn lại</span>
      <b className="block text-[19px] leading-tight whitespace-nowrap tabular-nums">{left} giây</b>
    </p>
  );
}

/** Đếm ngược trước khi câu hiện ra cùng lúc trên mọi máy. */
export function Ready({ position, total, endsAt }: { position: number; total: number; endsAt: number }) {
  const left = useSecondsLeft(endsAt);
  return (
    <div className="grid min-h-[50dvh] place-content-center gap-2 text-center">
      <h1 className="text-2xl font-bold">
        Câu {position} trên {total}
      </h1>
      <p role="timer" className="text-8xl font-extrabold tabular-nums">
        {left || "…"}
      </p>
      <p className="text-muted-foreground">Chuẩn bị, câu hỏi sắp hiện ra.</p>
    </div>
  );
}

export function Ranking({ ranking, final }: { ranking: Ranked[]; final: boolean }) {
  return (
    <section className="rounded-[18px] border bg-card p-4.5 sm:p-5.5">
      <h2 className="mb-2 text-xl font-bold">{final ? "Bảng xếp hạng chung cuộc" : "Bảng xếp hạng"}</h2>
      <ol className="tabular-nums">
        {ranking.map((player, i) => (
          <li
            key={i}
            className={cn(
              "flex items-baseline gap-3 px-2 py-2.5",
              player.mine ? "rounded-lg bg-accent font-semibold" : "border-b last:border-0",
            )}
          >
            <b className="w-8 flex-none">{player.place}</b>
            <span className="min-w-0 flex-1 wrap-anywhere">
              {player.learnerName}
              {player.mine && " (bạn)"}
            </span>
            <b>{points(player.score)}</b>
          </li>
        ))}
      </ol>
    </section>
  );
}
