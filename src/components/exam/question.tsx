"use client";

import { FlagIcon } from "lucide-react";
import { memo, useCallback, type ReactNode } from "react";
import { Content, readBlank } from "@/components/content";
import { Button } from "@/components/ui/button";
import { isLocked, type Group, type Question, type ResultQuestion } from "@/lib/api";
import type { Entry } from "@/lib/attempt-session";
import { points } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AnswerReview, Explanation, OutcomeLine } from "./answer-review";
import { BlankInput } from "./blank-input";
import { Choices } from "./choices";
import { EssayField } from "./essay-field";
import { Matching } from "./matching";
import { NumberField } from "./number-field";
import { Ordering } from "./ordering";
import { Statements } from "./statements";
import { WrittenItems } from "./written-items";

const NONE: string[] = [];
const NOTHING: Record<string, boolean> = {};

export const QuestionCard = memo(function QuestionCard({
  question,
  entry,
  onEntry,
  disabled,
  paper = false,
  written = false,
  markable = true,
  children,
}: {
  question: Question | ResultQuestion;
  entry: Entry;
  onEntry: (position: number, change: Partial<Entry>) => void;
  disabled: boolean;
  paper?: boolean;
  /** Đề in ra để làm bằng bút. */
  written?: boolean;
  markable?: boolean;
  /** Phần dưới câu trả lời, ở luyện tập và đấu trường. */
  children?: ReactNode;
}) {
  const { position } = question;
  const locked = isLocked(question);
  const { answer } = entry;
  const promptId = `de-${position}`;
  const choose = useCallback(
    (ids: string[]) => onEntry(position, { answer: ids.length ? { selected: ids } : null }),
    [onEntry, position],
  );
  const mark = useCallback(
    (statements: Record<string, boolean>) =>
      onEntry(position, { answer: Object.keys(statements).length ? { statements } : null }),
    [onEntry, position],
  );
  const write = useCallback(
    (text: string) => onEntry(position, { answer: text ? { text } : null }),
    [onEntry, position],
  );
  const shared = { disabled: disabled || locked, paper, labelledBy: promptId };
  const flag = (
    <Button
      variant="ghost"
      aria-pressed={entry.marked}
      aria-label={`Đánh dấu câu ${position}`}
      disabled={disabled}
      onClick={() => onEntry(position, { marked: !entry.marked })}
      className={cn("px-3 text-[15px]", paper && "min-h-9 font-paper hover:bg-secondary")}
    >
      <FlagIcon aria-hidden className={cn("size-4.5", entry.marked && "fill-destructive text-destructive")} />
      {entry.marked ? "Đã đánh dấu" : "Đánh dấu"}
    </Button>
  );
  return (
    <article
      id={`cau-${position}`}
      aria-label={`Câu ${position}`}
      className={cn("scroll-mt-[calc(var(--head)+1rem)]", !paper && "rounded-[18px] border bg-card p-4.5 sm:p-5.5")}
    >
      <div className="mb-1 flex flex-wrap items-center gap-x-2">
        <h2 className={paper ? "font-bold" : "font-semibold"}>
          Câu {position}
          {paper && "."}{" "}
          {question.points > 0 && (
            <span className="font-normal text-muted-foreground">({points(question.points)} điểm)</span>
          )}
        </h2>
        <div className="-mr-2 ml-auto flex">
          {!paper && !locked && answer && !["numeric", "fill_blank", "essay"].includes(question.type) && (
            <Button
              variant="ghost"
              aria-label={`Bỏ chọn câu ${position}`}
              disabled={disabled}
              onClick={() => choose(NONE)}
              className="px-3 text-[15px]"
            >
              Bỏ chọn
            </Button>
          )}
          {markable && flag}
        </div>
      </div>
      <div id={promptId} data-mark={`q${position}`}>
        {question.type === "fill_blank" && !locked ? (
          <Content
            text={question.prompt}
            className={paper ? "leading-9" : "text-lg/11"}
            blank={(id) => (
              <BlankInput
                id={id}
                text={answer?.blanks?.[id] ?? ""}
                onChange={(text) => {
                  const blanks = { ...answer?.blanks, [id]: text };
                  if (!text) delete blanks[id];
                  onEntry(position, { answer: Object.keys(blanks).length ? { blanks } : null });
                }}
                disabled={disabled}
                paper={paper}
              />
            )}
          />
        ) : (
          <Content
            text={question.prompt}
            blank={question.type === "fill_blank" ? readBlank : undefined}
            className={paper ? "" : "text-xl font-semibold sm:text-[22px]/8"}
          />
        )}
      </div>
      {question.type === "multiple_choice" && question.content.multiple && (
        <p className={cn("mt-2", paper ? "italic" : "text-muted-foreground")}>Chọn tất cả đáp án đúng.</p>
      )}
      <div className={cn(paper ? "mt-1.5" : "mt-4.5", locked && question.type !== "multiple_choice" && "hidden")}>
        {question.type === "multiple_choice" ? (
          <Choices
            content={question.content}
            selected={answer?.selected ?? NONE}
            onChange={choose}
            {...shared}
          />
        ) : question.type === "true_false" ? (
          <Statements
            statements={question.content.statements}
            chosen={answer?.statements ?? NOTHING}
            onChange={mark}
            {...shared}
          />
        ) : written && (question.type === "matching" || question.type === "ordering" || question.type === "essay") ? (
          <WrittenItems question={question} />
        ) : question.type === "matching" ? (
          <Matching
            content={question.content}
            pairs={answer?.pairs ?? {}}
            onChange={(pairs) => onEntry(position, { answer: Object.keys(pairs).length ? { pairs } : null })}
            {...shared}
          />
        ) : question.type === "ordering" ? (
          <Ordering
            items={question.content.items}
            order={answer?.order ?? NONE}
            onChange={(order) => onEntry(position, { answer: order.length ? { order } : null })}
            {...shared}
          />
        ) : question.type === "essay" ? (
          <EssayField
            text={answer?.essay ?? ""}
            onChange={(essay) => onEntry(position, { answer: essay ? { essay } : null })}
            {...shared}
          />
        ) : question.type === "fill_blank" ? (
          <p className={paper ? "italic" : "text-muted-foreground"}>
            Điền vào các ô trong đề.{" "}
            {question.content.caseSensitive ? "Viết đúng dấu, chữ hoa và chữ thường." : "Viết đúng dấu, không cần phân biệt chữ hoa."}
          </p>
        ) : (
          <NumberField content={question.content} text={answer?.text ?? ""} onChange={write} {...shared} />
        )}
      </div>
      {children}
    </article>
  );
});

/** Nút chốt câu, rồi đúng sai, đáp án và lời giải khi câu đã chốt. */
export function Feedback({ question, children }: { question: Question | ResultQuestion; children: ReactNode }) {
  return (
    <>
      {!isLocked(question) && <div className="mt-4.5 flex flex-wrap items-center gap-3">{children}</div>}
      <div role="status">
        {isLocked(question) && (
          <div className="mt-4.5 border-t pt-4">
            <div className="mb-3">
              <OutcomeLine question={question} />
            </div>
            <AnswerReview question={question} />
            <Explanation question={question} />
          </div>
        )}
      </div>
    </>
  );
}

/** Phần đề dùng chung cho nhiều câu. */
export const SharedPrompt = memo(function SharedPrompt({
  group,
  label,
  paper = false,
}: {
  group: Group;
  label: string;
  paper?: boolean;
}) {
  return (
    <section aria-label={label} className={cn(!paper && "rounded-[18px] border bg-card p-4.5 sm:p-5.5")}>
      <h2 className={cn("mb-2", paper ? "font-bold" : "font-semibold")}>{label}</h2>
      <div data-mark={`g${group.id}`}>
        <Content text={group.prompt} />
      </div>
    </section>
  );
});
