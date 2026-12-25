import Link from "next/link";
import type { ReactNode } from "react";
import { dateTime, points } from "@/lib/format";
import { percent, type ProgressAttempt, type Share } from "@/lib/stats";
import { cn } from "@/lib/utils";

export function Panel({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-[18px] border bg-card p-4.5 sm:p-5.5">
      <h2 className="text-lg font-bold">{title}</h2>
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function Tiles({ tiles }: { tiles: { label: string; value: string; note?: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {tiles.map(({ label, value, note }) => (
        <div key={label} className="min-w-0 rounded-[18px] border bg-card p-4">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="mt-0.5 text-2xl font-extrabold wrap-anywhere">{value}</dd>
          {note && <dd className="text-sm text-muted-foreground">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** Một thanh cho mỗi chương, mức độ hoặc dạng câu. */
export function ShareBars({ shares, unit = "câu" }: { shares: Share[]; unit?: string }) {
  return (
    <ul className="grid gap-3.5">
      {shares.map(({ label, note, count, credit }) => (
        <li key={`${label} ${note}`}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 font-medium wrap-anywhere">
              {label} <span className="text-sm font-normal text-muted-foreground">{[note, `${count} ${unit}`].filter(Boolean).join(", ")}</span>
            </span>
            <b className="tabular-nums">{percent(credit)}</b>
          </div>
          <div aria-hidden className="mt-1 h-3 rounded-r-sm bg-muted">
            <div className="h-full rounded-r-sm bg-ring" style={{ width: percentWidth(credit) }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

const percentWidth = (share: number) => `${Math.min(1, Math.max(0, share)) * 100}%`;

/** Mười cột từ 0 đến điểm tối đa. Điểm âm nằm ở cột đầu, điểm tối đa ở cột cuối. */
export function Histogram({ counts, maxScore }: { counts: number[]; maxScore: number | null }) {
  const highest = Math.max(...counts, 1);
  const edge = (i: number) => (maxScore === null ? `${i * 10}%` : points((maxScore * i) / 10));
  return (
    <div className="px-3">
      <ul className="flex h-44 items-end border-b border-input">
        {counts.map((count, i) => {
          const range = `${i ? `Từ ${edge(i)}` : "Dưới"} ${i === 9 ? "trở lên" : i ? `đến dưới ${edge(i + 1)}` : edge(1)}`;
          return (
            <li key={i} title={`${range}: ${count} lượt`} className="group flex h-full flex-1 flex-col items-center justify-end px-px">
              <span className="sr-only">
                {range}: {count} lượt
              </span>
              {count > 0 && (
                <>
                  <span aria-hidden className="text-sm font-semibold tabular-nums">
                    {count}
                  </span>
                  <span
                    aria-hidden
                    className="w-full max-w-10 rounded-t-sm bg-ring group-hover:opacity-80"
                    style={{ height: `${(count / highest) * 85}%` }}
                  />
                </>
              )}
            </li>
          );
        })}
      </ul>
      <div aria-hidden className="relative mt-1 h-5 text-[13px] text-muted-foreground tabular-nums">
        {Array.from({ length: 11 }, (_, i) => (
          <span key={i} className={cn("absolute -translate-x-1/2", i % 2 && "max-sm:hidden")} style={{ left: `${i * 10}%` }}>
            {edge(i)}
          </span>
        ))}
      </div>
    </div>
  );
}

export const OUTCOMES = [
  ["right", "Đúng", "bg-fill-right"],
  ["partial", "Đúng một phần", "bg-fill-partial"],
  ["wrong", "Sai", "bg-fill-wrong"],
  ["blank", "Bỏ trống", "bg-input"],
] as const;

export function OutcomeLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {OUTCOMES.map(([key, label, fill]) => (
        <li key={key} className="flex items-center gap-1.5">
          <span aria-hidden className={cn("size-3 rounded-[3px]", fill)} />
          {label}
        </li>
      ))}
    </ul>
  );
}

export function OutcomeBar(counts: Record<(typeof OUTCOMES)[number][0], number>) {
  const shown = OUTCOMES.filter(([key]) => counts[key] > 0);
  const text = shown.map(([key, label]) => `${label} ${counts[key]}`).join(", ");
  return (
    <div role="img" aria-label={text} title={text} className="flex h-3 gap-0.5 overflow-hidden rounded-sm">
      {shown.map(([key, , fill]) => (
        <span key={key} className={fill} style={{ flex: counts[key] }} />
      ))}
    </div>
  );
}

const SHOWN = 30; // nhiều hơn thì các điểm dính vào nhau trên điện thoại

/** Điểm các lượt theo thứ tự nộp. Mỗi chấm mở kết quả của lượt đó. */
export function ProgressChart({ attempts }: { attempts: ProgressAttempt[] }) {
  const shown = attempts.slice(-SHOWN);
  const dots = shown.map((a, i) => {
    const share = a.score / a.maxScore;
    // Điểm âm nằm ở vạch 0, số thật hiện khi rê chuột.
    return { ...a, share, x: shown.length > 1 ? (i / (shown.length - 1)) * 100 : 50, y: 100 - Math.max(0, share) * 100 };
  });
  return (
    <>
      <div className="flex gap-2">
        <div aria-hidden className="relative h-52 w-10 flex-none text-right text-[13px] text-muted-foreground tabular-nums">
          {[0, 50, 100].map((n) => (
            <span key={n} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - n}%` }}>
              {n}%
            </span>
          ))}
        </div>
        <div className="relative mx-2.5 h-52 flex-1">
          {[0, 50, 100].map((n) => (
            <span key={n} aria-hidden className={cn("absolute -inset-x-2.5 border-t", !n && "border-input")} style={{ top: `${100 - n}%` }} />
          ))}
          <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            <polyline
              points={dots.map(({ x, y }) => `${x},${y}`).join(" ")}
              fill="none"
              stroke="var(--ring)"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <ol>
            {dots.map(({ id, title, submittedAt, score, maxScore, share, x, y }) => (
              <li key={id} className="group absolute size-0 hover:z-10 focus-within:z-10" style={{ left: `${x}%`, top: `${y}%` }}>
                <Link
                  href={`/bai-da-lam/${id}`}
                  aria-label={`${title}, ${points(score)} trên ${points(maxScore)} điểm, nộp lúc ${dateTime(submittedAt)}`}
                  className="absolute grid size-6 -translate-1/2 place-items-center rounded-full outline-ring focus-visible:outline-2"
                >
                  <span className="size-2.5 rounded-full bg-ring ring-2 ring-card group-hover:size-3.5" />
                </Link>
                <div
                  aria-hidden
                  className={cn(
                    "pointer-events-none absolute hidden w-52 rounded-lg border bg-popover p-2.5 text-sm shadow-md group-focus-within:block group-hover:block",
                    y < 50 ? "top-4" : "bottom-4",
                    x < 50 ? "left-0" : "right-0",
                  )}
                >
                  <b className="line-clamp-2 wrap-anywhere">{title}</b>
                  <p>
                    {points(score)} / {points(maxScore)} điểm ({percent(share)})
                  </p>
                  <p className="text-muted-foreground">{dateTime(submittedAt)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <div aria-hidden className="mt-2.5 flex justify-between pl-14 text-[13px] text-muted-foreground">
        {(shown.length > 1 ? [shown[0], shown.at(-1)!] : shown).map((a) => (
          <span key={a.id}>{dateTime(a.submittedAt).split(" ").at(-1)}</span>
        ))}
      </div>
      {attempts.length > SHOWN && <p className="mt-2 text-sm text-muted-foreground">Biểu đồ hiện {SHOWN} lượt gần nhất.</p>}
    </>
  );
}
