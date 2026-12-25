"use client";

import { Button } from "@/components/ui/button";
import { newOption, type TrueFalse } from "@/lib/bank";
import { statementLetter } from "@/lib/layout";
import { Field, type OpenPanel } from "./field";
import { Check, MentionWarning } from "./multiple-choice";

const MAX_STATEMENTS = 10;

/** Phần trả lời của câu đúng sai. */
export function TrueFalseFields({
  value: { content, answer },
  onChange,
  panel,
  onPanel,
}: {
  value: TrueFalse;
  onChange: (change: Partial<Pick<TrueFalse, "content" | "answer">>) => void;
  panel: OpenPanel | null;
  onPanel: (panel: OpenPanel | null) => void;
}) {
  const { statements, fixedOrder } = content;
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 className="text-[17px] font-bold">Các ý</h2>
        <Check checked={fixedOrder} onChange={(on) => onChange({ content: { ...content, fixedOrder: on } })}>
          Không trộn các ý
        </Check>
      </div>
      <p className="text-muted-foreground">Chọn Đúng hoặc Sai cho từng ý.</p>
      <ul className="mt-2 space-y-4">
        {statements.map(({ id, text }, i) => {
          const name = `Ý ${statementLetter(i)}`;
          return (
            <li key={id}>
              <div role="group" aria-label={`Đáp án của ý ${statementLetter(i)}`} className="mb-1.5 flex items-center gap-2">
                <b className="w-7 text-[17px]">{statementLetter(i)})</b>
                {[true, false].map((is) => (
                  <button
                    key={String(is)}
                    type="button"
                    aria-pressed={answer.statements[id] === is}
                    onClick={() => onChange({ answer: { statements: { ...answer.statements, [id]: is } } })}
                    className="h-11 min-w-18 rounded-xl border-2 border-input px-3 font-bold outline-ring focus-visible:outline-2 focus-visible:outline-offset-2 aria-pressed:border-success aria-pressed:bg-success aria-pressed:text-card"
                  >
                    {is ? "Đúng" : "Sai"}
                  </button>
                ))}
              </div>
              <Field
                id={id}
                name={name}
                hint={name}
                value={text}
                onChange={(next) =>
                  onChange({
                    content: { ...content, statements: statements.map((s) => (s.id === id ? { ...s, text: next } : s)) },
                  })
                }
                panel={panel}
                onPanel={onPanel}
                tools={
                  statements.length > 1 && (
                    <Button
                      variant="ghost"
                      aria-label={`Xóa ý ${statementLetter(i)}`}
                      onClick={() => {
                        if (panel?.field === id) onPanel(null);
                        const rest = { ...answer.statements };
                        delete rest[id];
                        onChange({
                          content: { ...content, statements: statements.filter((s) => s.id !== id) },
                          answer: { statements: rest },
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
                    text={text}
                    fixedOrder={fixedOrder}
                    onFix={() => onChange({ content: { ...content, fixedOrder: true } })}
                  />
                }
              />
            </li>
          );
        })}
      </ul>
      {statements.length < MAX_STATEMENTS && (
        <Button
          variant="outline"
          className="mt-3"
          onClick={() => onChange({ content: { ...content, statements: [...statements, newOption()] } })}
        >
          Thêm ý
        </Button>
      )}
      {statements.length !== 4 && (
        <p className="mt-3 rounded-[14px] bg-accent px-3.5 py-2.5">
          Cách tính điểm theo đề THPT 2025 cần đúng 4 ý. Câu này có {statements.length} ý nên luôn chia đều điểm cho
          các ý.
        </p>
      )}
    </div>
  );
}
