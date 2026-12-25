"use client";

import type { MouseEvent } from "react";
import { Content } from "@/components/content";
import { Choices } from "@/components/exam/choices";
import type { BankQuestion } from "@/lib/bank";
import { EXPLANATION, PROMPT, SHARED } from "./field";

const NONE: string[] = [];

/** Câu hỏi như học sinh sẽ thấy. Bấm vào công thức thì gọi onFormula với ô chứa nó và thứ tự trong ô. */
export function Preview({ value, onFormula }: { value: BankQuestion; onFormula: (field: string, n: number) => void }) {
  const { group, prompt, content, explanation } = value;

  function pick(event: MouseEvent) {
    const formula = (event.target as Element).closest(".katex, .katex-error");
    const label = formula?.closest("label");
    const box = label ?? formula?.closest("[data-source]");
    if (!formula || !box) return;
    const field = label
      ? content.options[[...label.parentElement!.children].indexOf(label)].id
      : box.getAttribute("data-source")!;
    onFormula(field, [...box.querySelectorAll(".katex, .katex-error")].indexOf(formula));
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
        <Content text={prompt || "Đề bài hiện ở đây."} className="text-xl font-semibold sm:text-[22px]/8" />
      </div>
      {content.multiple && <p className="text-muted-foreground">Chọn tất cả đáp án đúng.</p>}
      <Choices
        content={content}
        selected={NONE}
        onChange={() => {}}
        disabled
        paper={false}
        labelledBy="xem-de"
      />
      {explanation.trim() && (
        <div data-source={EXPLANATION} className="rounded-[14px] bg-accent p-4">
          <h3 className="mb-1 font-semibold">Giải thích</h3>
          <Content text={explanation} />
        </div>
      )}
    </aside>
  );
}
