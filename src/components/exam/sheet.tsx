"use client";

import { FlagIcon } from "lucide-react";
import type { Question } from "@/lib/api";
import type { Entry } from "@/lib/attempt-session";
import { letter, sheetRows } from "@/lib/layout";
import { cn } from "@/lib/utils";

export const isDone = (entry: Entry) => !!entry.answer?.selected.length;

type Props = {
  questions: Question[];
  entries: Record<number, Entry>;
  current: number;
  onJump: (index: number) => void;
};

const describe = (position: number, entry: Entry) =>
  `Câu ${position}, ${isDone(entry) ? "đã làm" : "chưa làm"}${entry.marked ? ", đã đánh dấu" : ""}`;

const Flag = () => (
  <FlagIcon
    aria-hidden
    className="absolute -top-1 -right-1 size-4 fill-destructive text-destructive"
  />
);

/** Ô số để nhảy đến câu bất kỳ. */
export function QuestionList({ questions, entries, current, onJump }: Props) {
  const done = questions.filter((q) => isDone(entries[q.position])).length;
  return (
    <div>
      <div className="mb-3.5 flex items-baseline justify-between gap-3">
        <h2 className="text-[17px] font-bold">Câu hỏi</h2>
        <span className="text-muted-foreground">
          Đã làm {done}/{questions.length}
        </span>
      </div>
      <div className="grid grid-cols-5 gap-2">
        {questions.map(({ position }, i) => {
          const entry = entries[position];
          return (
            <button
              key={position}
              onClick={() => onJump(i)}
              aria-label={describe(position, entry)}
              aria-current={i === current}
              className={cn(
                "relative h-11 rounded-lg border font-semibold outline-ring focus-visible:outline-2 focus-visible:outline-offset-2 aria-[current=true]:ring-2 aria-[current=true]:ring-ring",
                isDone(entry) && "border-transparent bg-accent text-ring",
              )}
            >
              {position}
              {entry.marked && <Flag />}
            </button>
          );
        })}
      </div>
      <p className="mt-3.5 text-sm text-muted-foreground">
        Ô tô màu là câu đã làm. Lá cờ là câu đã đánh dấu.
      </p>
    </div>
  );
}

/** Phiếu trả lời của đề giấy. Hàng thừa bị mờ và không bấm được. */
export function AnswerSheet({
  questions,
  entries,
  current,
  onJump,
  onEntry,
  disabled,
}: Props & { onEntry: (position: number, change: Partial<Entry>) => void; disabled: boolean }) {
  const rows = sheetRows(questions.length);
  const done = questions.filter((q) => isDone(entries[q.position])).length;
  return (
    <div className="paper font-sans">
      <h2 className="text-center text-lg font-bold">PHIẾU TRẢ LỜI</h2>
      <p className="mb-2.5 text-center text-sm text-muted-foreground">
        Đã làm {done}/{questions.length}. Bấm lại ô đã tô để bỏ chọn.
        {questions.some((q) => q.content.multiple) && " Dấu + là câu chọn nhiều đáp án."}
      </p>
      <div
        className="grid gap-x-3.5 text-sm min-[900px]:grid-flow-col min-[900px]:auto-cols-fr min-[900px]:grid-rows-[repeat(var(--rows),auto)]"
        style={{ "--rows": rows > 20 ? Math.ceil(rows / 20) * 10 : rows } as React.CSSProperties}
      >
        {Array.from({ length: rows }, (_, i) => {
          const question = questions[i];
          const line = cn(
            "flex min-h-11.5 flex-wrap items-center gap-1.5 border-b min-[900px]:min-h-7.25 min-[900px]:gap-0.5",
            (i + 1) % 5 ? "border-[#dcdcdc]" : "border-[#6b6b6b]",
          );
          const bubble =
            "grid size-10 flex-none place-items-center rounded-full border text-[15px] leading-none min-[900px]:size-6 min-[900px]:text-xs";
          if (!question)
            return (
              <div key={i} aria-hidden className={cn(line, "text-[#767676]")}>
                <span className="w-8">{i + 1}</span>
                {["A", "B", "C", "D"].map((l) => (
                  <span key={l} className={cn(bubble, "border-[#cfcfcf] text-[#8a8a8a]")}>
                    {l}
                  </span>
                ))}
              </div>
            );
          const { position, content } = question;
          const entry = entries[position];
          const selected = entry.answer?.selected ?? [];
          const toggle = (id: string) => {
            const next = selected.includes(id)
              ? selected.filter((other) => other !== id)
              : content.multiple
                ? [...selected, id]
                : [id];
            onEntry(position, { answer: next.length ? { selected: next } : null });
          };
          return (
            <div key={i} role="group" aria-label={`Câu ${position}`} className={line}>
              <button
                onClick={() => onJump(i)}
                aria-label={`Đến ${describe(position, entry)}`}
                className={cn(
                  "relative h-11 w-8 text-left font-bold min-[900px]:h-7",
                  i === current && "underline decoration-2 underline-offset-3",
                )}
              >
                {position}
                {content.multiple && "+"}
                {entry.marked && <Flag />}
              </button>
              {content.options.map(({ id }, n) => (
                <button
                  key={id}
                  disabled={disabled}
                  aria-pressed={selected.includes(id)}
                  aria-label={`Câu ${position}, đáp án ${letter(n)}`}
                  onClick={() => toggle(id)}
                  className={cn(
                    bubble,
                    "border-[#6b6b6b] outline-offset-2 focus-visible:outline-2 aria-pressed:border-[#141414] aria-pressed:bg-[#141414] aria-pressed:text-white",
                  )}
                >
                  {letter(n)}
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
