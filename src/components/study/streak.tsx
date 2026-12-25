import { CheckIcon, FlameIcon } from "lucide-react";
import { dayMonth, lastWeek, type Study } from "@/lib/study";
import { cn } from "@/lib/utils";

/** Số ngày học liên tiếp và bảy ngày gần nhất. */
export function Streak({ study }: { study: Study }) {
  const { streak, bestStreak, today, days } = study;
  return (
    <section className="rounded-[18px] border bg-card p-4.5 sm:p-5.5">
      <div className="flex items-center gap-3">
        <FlameIcon aria-hidden className={cn("size-9", streak ? "fill-notice text-notice-border" : "text-muted-foreground")} />
        <div>
          <h2 className="text-xl font-bold">{streak ? `Chuỗi ${streak} ngày` : "Chưa có chuỗi ngày học"}</h2>
          <p className="text-sm text-muted-foreground">
            {days.includes(today)
              ? "Hôm nay bạn đã học."
              : streak
                ? "Nộp một bài hoặc ôn một câu hôm nay để giữ chuỗi."
                : "Nộp một bài hoặc ôn một câu để bắt đầu."}
            {bestStreak > streak && ` Dài nhất: ${bestStreak} ngày.`}
          </p>
        </div>
      </div>
      <ol className="mt-4 grid max-w-90 grid-cols-7 gap-1.5">
        {lastWeek(study).map(({ day, name, studied }) => (
          <li key={day} className="grid justify-items-center gap-1 text-sm">
            <span aria-hidden className={day === today ? "font-bold" : "text-muted-foreground"}>
              {name}
            </span>
            <span
              className={cn(
                "grid size-9 place-items-center rounded-full",
                studied ? "bg-success-muted text-success" : "border border-dashed border-input",
              )}
            >
              {studied && <CheckIcon aria-hidden className="size-5" strokeWidth={3} />}
              <span className="sr-only">
                {name} {dayMonth(day)}: {studied ? "có học" : "không học"}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
