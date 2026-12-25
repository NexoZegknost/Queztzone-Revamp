"use client";

import { TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { newOption, type MultipleChoice } from "@/lib/bank";
import { letter } from "@/lib/layout";
import { choiceMention } from "@/lib/question-text";
import { Field, type OpenPanel } from "./field";

const MAX_OPTIONS = 10;

/** Phần trả lời của câu trắc nghiệm. */
export function MultipleChoiceFields({
  value: { content, answer },
  onChange,
  panel,
  onPanel,
}: {
  value: MultipleChoice;
  onChange: (change: Partial<Pick<MultipleChoice, "content" | "answer">>) => void;
  panel: OpenPanel | null;
  onPanel: (panel: OpenPanel | null) => void;
}) {
  const { options, multiple, fixedOrder } = content;
  const { correct } = answer;
  const mark = (id: string) =>
    onChange({
      answer: {
        correct: !multiple ? [id] : correct.includes(id) ? correct.filter((c) => c !== id) : [...correct, id],
      },
    });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 className="text-[17px] font-bold">Các phương án</h2>
        <div className="flex flex-wrap gap-x-5">
          <Check
            checked={multiple}
            onChange={(on) =>
              onChange({ content: { ...content, multiple: on }, answer: { correct: on ? correct : correct.slice(0, 1) } })
            }
          >
            Có nhiều đáp án đúng
          </Check>
          <Check checked={fixedOrder} onChange={(on) => onChange({ content: { ...content, fixedOrder: on } })}>
            Không trộn phương án
          </Check>
        </div>
      </div>
      <p className="text-muted-foreground">Bấm vào chữ cái để chọn đáp án đúng.</p>
      <ul className="mt-2 space-y-3">
        {options.map((option, i) => {
          const on = correct.includes(option.id);
          return (
            <li key={option.id} className="flex items-start gap-2.5">
              <button
                type="button"
                aria-pressed={on}
                aria-label={`Phương án ${letter(i)} là đáp án đúng`}
                onClick={() => mark(option.id)}
                className="mt-0.5 size-11 flex-none rounded-xl border-2 border-input text-[17px] font-bold outline-ring focus-visible:outline-2 focus-visible:outline-offset-2 aria-pressed:border-success aria-pressed:bg-success aria-pressed:text-card"
              >
                {letter(i)}
              </button>
              <div className="min-w-0 flex-1">
                <Field
                  id={option.id}
                  name={`Phương án ${letter(i)}`}
                  hint={`Phương án ${letter(i)}`}
                  value={option.text}
                  onChange={(text) =>
                    onChange({
                      content: { ...content, options: options.map((o) => (o.id === option.id ? { ...o, text } : o)) },
                    })
                  }
                  panel={panel}
                  onPanel={onPanel}
                  tools={
                    options.length > 2 && (
                      <Button
                        variant="ghost"
                        aria-label={`Xóa phương án ${letter(i)}`}
                        onClick={() => {
                          if (panel?.field === option.id) onPanel(null);
                          onChange({
                            content: { ...content, options: options.filter((o) => o.id !== option.id) },
                            answer: { correct: correct.filter((c) => c !== option.id) },
                          });
                        }}
                        className="ml-auto rounded-lg px-2 text-[15px] text-destructive"
                      >
                        Xóa
                      </Button>
                    )
                  }
                  warning={
                    <MentionWarning
                      text={option.text}
                      fixedOrder={fixedOrder}
                      onFix={() => onChange({ content: { ...content, fixedOrder: true } })}
                    />
                  }
                />
              </div>
            </li>
          );
        })}
      </ul>
      {options.length < MAX_OPTIONS && (
        <Button
          variant="outline"
          className="mt-3 ml-13.5"
          onClick={() => onChange({ content: { ...content, options: [...options, newOption()] } })}
        >
          Thêm phương án
        </Button>
      )}
    </div>
  );
}

export function MentionWarning({ text, fixedOrder, onFix }: { text: string; fixedOrder: boolean; onFix: () => void }) {
  const mention = fixedOrder ? "" : choiceMention(text);
  if (!mention) return null;
  return (
    <p className="mt-1.5 font-medium">
      <TriangleAlertIcon aria-hidden className="mr-1.5 inline size-4.5 align-text-bottom" />
      Nhắc đến “{mention}” sẽ sai khi bài kiểm tra trộn đáp án. Hãy viết rõ nội dung, hoặc{" "}
      <button type="button" onClick={onFix} className="underline underline-offset-4">
        giữ nguyên thứ tự
      </button>{" "}
      của câu này.
    </p>
  );
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-5 accent-primary"
      />
      {children}
    </label>
  );
}
