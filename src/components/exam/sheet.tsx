"use client";

import { FlagIcon } from "lucide-react";
import { isLocked, type Question } from "@/lib/api";
import type { Entry } from "@/lib/attempt-session";
import { missing } from "@/lib/answer";
import { letter, sheetRows, statementLetter } from "@/lib/layout";
import { cn } from "@/lib/utils";
import { outcomes } from "./answer-review";
import { NumberField } from "./number-field";
import { toggleStatement } from "./statements";

type Props = {
  questions: Question[];
  entries: Record<number, Entry>;
  current: number;
  onJump: (index: number) => void;
};

const isDone = (question: Question, entry: Entry) => !missing(question, entry.answer);

const describe = (question: Question, entry: Entry) =>
  `Câu ${question.position}, ${isLocked(question) ? outcomes[question.outcome].text.toLowerCase() : isDone(question, entry) ? "đã làm" : "chưa làm"}${entry.marked ? ", đã đánh dấu" : ""}`;

const Flag = () => (
  <FlagIcon
    aria-hidden
    className="absolute -top-1 -right-1 size-4 fill-destructive text-destructive"
  />
);

/** Ô số để nhảy đến câu bất kỳ. Ở luyện tập, câu đã chốt có màu và dấu đúng sai. */
export function QuestionList({ questions, entries, current, onJump, practice }: Props & { practice: boolean }) {
  const done = questions.filter((q) => (practice ? isLocked(q) : isDone(q, entries[q.position]))).length;
  return (
    <div>
      <div className="mb-3.5 flex items-baseline justify-between gap-3">
        <h2 className="text-[17px] font-bold">Câu hỏi</h2>
        <span className="text-muted-foreground">
          {practice ? "Đã chốt" : "Đã làm"} {done}/{questions.length}
        </span>
      </div>
      <div className="grid grid-cols-5 gap-2">
        {questions.map((question, i) => {
          const { position } = question;
          const entry = entries[position];
          const outcome = isLocked(question) ? outcomes[question.outcome] : undefined;
          return (
            <button
              key={position}
              onClick={() => onJump(i)}
              aria-label={describe(question, entry)}
              aria-current={i === current}
              className={cn(
                "relative h-11 rounded-lg border font-semibold outline-ring focus-visible:outline-2 focus-visible:outline-offset-2 aria-[current=true]:ring-2 aria-[current=true]:ring-ring",
                outcome
                  ? cn("flex items-center justify-center gap-0.5 border-transparent", outcome.fill, outcome.color)
                  : isDone(question, entry) && "border-transparent bg-accent text-ring",
              )}
            >
              {position}
              {outcome && <outcome.icon aria-hidden className="size-3.5" strokeWidth={3} />}
              {entry.marked && <Flag />}
            </button>
          );
        })}
      </div>
      <p className="mt-3.5 text-sm text-muted-foreground">
        {practice ? "Ô có dấu là câu đã chốt." : "Ô tô màu là câu đã làm."} Lá cờ là câu đã đánh dấu.
      </p>
    </div>
  );
}

const bubble =
  "grid size-10 flex-none place-items-center rounded-full border text-[15px] leading-none min-[900px]:size-6 min-[900px]:text-xs";
const line = "flex min-h-11.5 items-center gap-1.5 border-b border-[#dcdcdc] min-[900px]:min-h-7.25 min-[900px]:gap-0.5";

function Bubble({ pressed, ...props }: { pressed: boolean } & React.ComponentProps<"button">) {
  return (
    <button
      aria-pressed={pressed}
      className={cn(
        bubble,
        "border-[#6b6b6b] outline-offset-2 focus-visible:outline-2 aria-pressed:border-[#141414] aria-pressed:bg-[#141414] aria-pressed:text-white",
      )}
      {...props}
    />
  );
}

/** Phiếu trả lời của đề giấy, mỗi dạng câu một phần. Hàng thừa bị mờ và không bấm được. */
export function AnswerSheet({
  questions,
  entries,
  current,
  onJump,
  onEntry,
  disabled,
}: Props & { onEntry: (position: number, change: Partial<Entry>) => void; disabled: boolean }) {
  const choices = questions.filter((q) => q.type === "multiple_choice");
  const trueFalse = questions.filter((q) => q.type === "true_false");
  const numeric = questions.filter((q) => q.type === "numeric");
  const others = questions.filter((q) => !["multiple_choice", "true_false", "numeric"].includes(q.type));
  const mixed = choices.length < questions.length;
  const rows = sheetRows(choices.length);
  const done = questions.filter((q) => isDone(q, entries[q.position])).length;
  const heading = "mt-4 mb-1 text-[15px] font-bold";

  const jump = (question: Question) => {
    const { position } = question;
    const entry = entries[position];
    return (
      <button
        onClick={() => onJump(position - 1)}
        aria-label={`Đến ${describe(question, entry)}`}
        className={cn(
          "relative h-11 w-8 flex-none text-left font-bold min-[900px]:h-7",
          position - 1 === current && "underline decoration-2 underline-offset-3",
        )}
      >
        {position}
        {question.type === "multiple_choice" && question.content.multiple && "+"}
        {entry.marked && <Flag />}
      </button>
    );
  };

  return (
    <div className="paper font-sans">
      <h2 className="text-center text-lg font-bold">PHIẾU TRẢ LỜI</h2>
      <p className="mb-2.5 text-center text-sm text-muted-foreground">
        Đã làm {done}/{questions.length}. Bấm lại ô đã tô để bỏ chọn.
        {choices.some((q) => q.content.multiple) && " Dấu + là câu chọn nhiều đáp án."}
      </p>
      {mixed && rows > 0 && <h3 className={heading}>Trắc nghiệm</h3>}
      <div
        className="grid gap-x-3.5 text-sm min-[900px]:grid-flow-col min-[900px]:auto-cols-fr min-[900px]:grid-rows-[repeat(var(--rows),auto)]"
        style={{ "--rows": rows > 20 ? Math.ceil(rows / 20) * 10 : rows } as React.CSSProperties}
      >
        {Array.from({ length: rows }, (_, i) => {
          const question = choices[i];
          const row = cn(line, (i + 1) % 5 === 0 && "border-[#6b6b6b]");
          if (!question)
            return (
              <div key={i} aria-hidden className={cn(row, "text-[#767676]")}>
                <span className="w-8">{!mixed && i + 1}</span>
                {["A", "B", "C", "D"].map((l) => (
                  <span key={l} className={cn(bubble, "border-[#cfcfcf] text-[#8a8a8a]")}>
                    {l}
                  </span>
                ))}
              </div>
            );
          const { position, content } = question;
          const selected = entries[position].answer?.selected ?? [];
          const toggle = (id: string) => {
            const next = selected.includes(id)
              ? selected.filter((other) => other !== id)
              : content.multiple
                ? [...selected, id]
                : [id];
            onEntry(position, { answer: next.length ? { selected: next } : null });
          };
          return (
            <div key={i} role="group" aria-label={`Câu ${position}`} className={row}>
              {jump(question)}
              <div className="flex flex-wrap gap-[inherit]">
                {content.options.map(({ id }, n) => (
                  <Bubble
                    key={id}
                    disabled={disabled}
                    pressed={selected.includes(id)}
                    aria-label={`Câu ${position}, đáp án ${letter(n)}`}
                    onClick={() => toggle(id)}
                  >
                    {letter(n)}
                  </Bubble>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {trueFalse.length > 0 && <h3 className={heading}>Đúng sai</h3>}
      {trueFalse.map((question) => {
        const { position, content } = question;
        const chosen = entries[position].answer?.statements ?? {};
        return (
          <div key={position} role="group" aria-label={`Câu ${position}`} className={cn(line, "py-1 text-sm")}>
            {jump(question)}
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {content.statements.map(({ id }, n) => (
                <div key={id} className="flex items-center gap-1">
                  <span className="w-4">{statementLetter(n)})</span>
                  {[true, false].map((value) => (
                    <Bubble
                      key={String(value)}
                      disabled={disabled}
                      pressed={chosen[id] === value}
                      aria-label={`Câu ${position}, ý ${statementLetter(n)}, ${value ? "đúng" : "sai"}`}
                      onClick={() => {
                        const statements = toggleStatement(chosen, id, value);
                        onEntry(position, { answer: Object.keys(statements).length ? { statements } : null });
                      }}
                    >
                      {value ? "Đ" : "S"}
                    </Bubble>
                  ))}
                </div>
              ))}
            </div>
          </div>
        );
      })}
      {numeric.length > 0 && <h3 className={heading}>Trả lời ngắn</h3>}
      {numeric.map((question) => {
        const { position, content } = question;
        return (
          <div key={position} className={cn(line, "py-1 text-sm")}>
            {jump(question)}
            <NumberField
              content={content}
              text={entries[position].answer?.text ?? ""}
              onChange={(text) => onEntry(position, { answer: text ? { text } : null })}
              disabled={disabled}
              label={`Câu ${position}, câu trả lời`}
            />
          </div>
        );
      })}
      {others.length > 0 && <h3 className={heading}>Làm trong đề</h3>}
      {others.map((question) => (
        <div key={question.position} className={cn(line, "text-sm")}>
          {jump(question)}
          {missing(question, entries[question.position].answer) || "Đã làm"}
        </div>
      ))}
    </div>
  );
}
