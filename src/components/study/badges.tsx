import { BrainIcon, ClipboardCheckIcon, FlameIcon, RepeatIcon } from "lucide-react";
import { points } from "@/lib/format";
import { badges, nextGoal, type Study } from "@/lib/study";
import { cn } from "@/lib/utils";

const icons = { bestStreak: FlameIcon, attempts: ClipboardCheckIcon, reviews: RepeatIcon, mastered: BrainIcon };

export function Badges({ study }: { study: Study }) {
  return (
    <section>
      <h2 className="mb-3 text-[22px] font-bold">Huy hiệu</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {badges.map(({ key, name, unit, goals }) => {
          const value = study[key];
          const next = nextGoal(value, goals);
          const Icon = icons[key];
          return (
            <article key={key} className="rounded-[18px] border bg-card p-4.5 sm:p-5.5">
              <h3 className="text-lg font-bold">{name}</h3>
              <p className="text-sm text-muted-foreground">
                {points(value)}
                {next && ` trên ${points(next)}`} {unit}
                {!next && ", đã đạt mọi mốc"}
              </p>
              <ul className="mt-3 grid grid-cols-4 gap-2">
                {goals.map((goal) => {
                  const earned = value >= goal;
                  return (
                    <li key={goal} className="grid justify-items-center gap-1">
                      <span
                        className={cn(
                          "grid size-13 place-items-center rounded-full border-2",
                          earned
                            ? "border-notice-border bg-notice"
                            : "border-dashed border-input text-muted-foreground",
                        )}
                      >
                        <Icon aria-hidden className="size-6" />
                      </span>
                      <span className={cn("text-sm tabular-nums", earned ? "font-bold" : "text-muted-foreground")}>
                        {points(goal)}
                        <span className="sr-only">
                          {" "}
                          {unit}: {earned ? "đã đạt" : "chưa đạt"}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </article>
          );
        })}
      </div>
    </section>
  );
}
