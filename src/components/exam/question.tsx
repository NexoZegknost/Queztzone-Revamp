"use client";

import { FlagIcon } from "lucide-react";
import { memo, useCallback } from "react";
import { Content } from "@/components/content";
import { Button } from "@/components/ui/button";
import type { Group, Question } from "@/lib/api";
import type { Entry } from "@/lib/attempt-session";
import { points } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Choices } from "./choices";
import { NumberField } from "./number-field";
import { Statements } from "./statements";

const NONE: string[] = [];
const NOTHING: Record<string, boolean> = {};

export const QuestionCard = memo(function QuestionCard({
  question,
  entry,
  onEntry,
  disabled,
  paper = false,
}: {
  question: Question;
  entry: Entry;
  onEntry: (position: number, change: Partial<Entry>) => void;
  disabled: boolean;
  paper?: boolean;
}) {
  const { position } = question;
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
  const shared = { disabled, paper, labelledBy: promptId };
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
          <span className="font-normal text-muted-foreground">({points(question.points)} điểm)</span>
        </h2>
        <div className="-mr-2 ml-auto flex">
          {!paper && answer && question.type !== "numeric" && (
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
          {flag}
        </div>
      </div>
      <div id={promptId} data-mark={`q${position}`}>
        <Content text={question.prompt} className={paper ? "" : "text-xl font-semibold sm:text-[22px]/8"} />
      </div>
      {question.type === "multiple_choice" && question.content.multiple && (
        <p className={cn("mt-2", paper ? "italic" : "text-muted-foreground")}>Chọn tất cả đáp án đúng.</p>
      )}
      <div className={paper ? "mt-1.5" : "mt-4.5"}>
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
        ) : (
          <NumberField content={question.content} text={answer?.text ?? ""} onChange={write} {...shared} />
        )}
      </div>
    </article>
  );
});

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
