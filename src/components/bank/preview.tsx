"use client";

import { useState, type MouseEvent } from "react";
import { Content, readBlank } from "@/components/content";
import { Choices } from "@/components/exam/choices";
import { Matching } from "@/components/exam/matching";
import { NumberField } from "@/components/exam/number-field";
import { Ordering } from "@/components/exam/ordering";
import { Statements } from "@/components/exam/statements";
import { isNumber, isRightNumber } from "@/lib/answer";
import type { BankQuestion, Numeric } from "@/lib/bank";
import { cn } from "@/lib/utils";
import { EXPLANATION, PROMPT, SHARED } from "./field";

const NONE: string[] = [];
const shown = { disabled: true, paper: false, labelledBy: "xem-de" };

/** Ô gõ thử, cho biết ngay câu trả lời được tính đúng hay sai. */
function TryNumber({ content, answer: { value } }: Numeric) {
  const [text, setText] = useState("");
  const right = isRightNumber(content, value, text);
  return (
    <div>
      <NumberField
        content={{ exact: content.exact, decimals: content.decimals ?? undefined }}
        text={text}
        onChange={setText}
        disabled={false}
        labelledBy="xem-de"
      />
      <p role="status" className={cn("mt-2 font-medium", right ? "text-success" : "text-muted-foreground")}>
        {!isNumber(value)
          ? "Nhập đáp án rồi gõ thử ở đây."
          : !isNumber(text)
            ? "Gõ thử một câu trả lời để xem có được tính đúng không."
            : right
              ? "Được tính đúng"
              : "Bị tính sai"}
      </p>
    </div>
  );
}

/** Câu hỏi như học sinh sẽ thấy. Bấm vào công thức thì gọi onFormula với ô chứa nó và thứ tự trong ô. */
export function Preview({ value, onFormula }: { value: BankQuestion; onFormula: (field: string, n: number) => void }) {
  const { group, prompt, explanation } = value;

  function pick(event: MouseEvent) {
    const formula = (event.target as Element).closest(".katex, .katex-error");
    const box = formula?.closest("[data-source]");
    if (!formula || !box) return;
    onFormula(box.getAttribute("data-source")!, [...box.querySelectorAll(".katex, .katex-error")].indexOf(formula));
  }

  return (
    <aside
      aria-label="Xem trước"
      onClick={pick}
      className="min-w-0 space-y-4.5 rounded-[18px] border bg-card p-4.5 sm:p-5.5 [&_:is(.katex,.katex-error)]:cursor-pointer [&_:is(.katex,.katex-error)]:rounded-sm [&_:is(.katex,.katex-error)]:hover:bg-accent"
    >
      <div>
        <h2 className="font-semibold">Xem trước, chưa trộn</h2>
        <p className="text-sm text-muted-foreground">Bấm vào công thức để sửa.</p>
      </div>
      {group && (
        <div data-source={SHARED} className="border-b pb-4.5">
          <Content text={group.prompt || "Phần dùng chung hiện ở đây."} />
        </div>
      )}
      <div id="xem-de" data-source={PROMPT}>
        <Content
          text={prompt || "Đề bài hiện ở đây."}
          blank={value.type === "fill_blank" ? readBlank : undefined}
          className="text-xl font-semibold sm:text-[22px]/8"
        />
      </div>
      {value.type === "multiple_choice" ? (
        <>
          {value.content.multiple && <p className="text-muted-foreground">Chọn tất cả đáp án đúng.</p>}
          <Choices content={value.content} selected={NONE} onChange={() => {}} {...shown} />
        </>
      ) : value.type === "true_false" ? (
        <Statements statements={value.content.statements} chosen={{}} onChange={() => {}} {...shown} />
      ) : value.type === "numeric" ? (
        <TryNumber {...value} />
      ) : value.type === "matching" ? (
        <Matching content={value.content} pairs={{}} onChange={() => {}} {...shown} />
      ) : value.type === "ordering" ? (
        <Ordering items={value.content.items} order={NONE} onChange={() => {}} {...shown} />
      ) : null}
      {explanation.trim() && (
        <div data-source={EXPLANATION} className="rounded-[14px] bg-accent p-4">
          <h3 className="mb-1 font-semibold">Giải thích</h3>
          <Content text={explanation} />
        </div>
      )}
    </aside>
  );
}
