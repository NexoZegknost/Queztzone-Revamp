"use client";

import { SquareDashedIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { blanksIn } from "@/lib/answer";
import type { FillBlank } from "@/lib/bank";
import { PROMPT } from "./field";
import { Check } from "./multiple-choice";

const MAX_BLANKS = 10;

/** Nút dưới ô đề bài: đổi chữ đang bôi đen thành chỗ trống, chữ đó thành đáp án. */
export function MakeBlank({
  prompt,
  disabled,
  onMake,
}: {
  prompt: string;
  disabled: boolean;
  onMake: (prompt: string, id: string, answer: string) => void;
}) {
  const used = blanksIn(prompt);
  const free = Array.from({ length: MAX_BLANKS }, (_, i) => String(i + 1)).find((id) => !used.includes(id));
  return (
    <Button
      variant="ghost"
      disabled={disabled || !free}
      onClick={() => {
        const box = document.querySelector<HTMLTextAreaElement>(`[data-field="${PROMPT}"] textarea`)!;
        const { selectionStart: start, selectionEnd: end } = box;
        const picked = prompt.slice(start, end);
        const answer = /\[\[|\$/.test(picked) ? "" : picked.trim();
        onMake(`${prompt.slice(0, answer ? start : end)}[[${free}]]${prompt.slice(end)}`, free!, answer);
        box.focus();
      }}
      className="rounded-lg px-2 text-[15px]"
    >
      <SquareDashedIcon aria-hidden className="size-4.5 text-ring" />
      Tạo chỗ trống
    </Button>
  );
}

/** Đáp án của từng chỗ trống có trong đề. */
export function BlankFields({
  prompt,
  value: { content, answer },
  onChange,
}: {
  prompt: string;
  value: FillBlank;
  onChange: (change: Partial<Pick<FillBlank, "content" | "answer">>) => void;
}) {
  const blanks = blanksIn(prompt);
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 className="text-[17px] font-bold">Đáp án các chỗ trống</h2>
        <Check
          checked={content.caseSensitive}
          onChange={(on) => onChange({ content: { ...content, caseSensitive: on } })}
        >
          Phân biệt chữ hoa
        </Check>
      </div>
      <p className="text-muted-foreground">
        Bôi đen một từ trong đề bài rồi bấm “Tạo chỗ trống”. Mỗi dòng ghi một cách viết được chấp nhận. Học sinh phải viết
        đúng dấu, còn hoà và hòa được coi như nhau.
      </p>
      <ul className="mt-2 space-y-3">
        {blanks.map((id) => (
          <li key={id}>
            <label className="flex items-start gap-3">
              <b className="w-10 flex-none pt-2.5">({id})</b>
              <Textarea
                aria-label={`Đáp án chỗ trống ${id}`}
                rows={1}
                placeholder="Ví dụ: Hà Nội"
                value={(answer.blanks[id] ?? []).join("\n")}
                onChange={(e) =>
                  onChange({
                    answer: { blanks: { ...answer.blanks, [id]: e.target.value.split("\n").map((line) => line.slice(0, 100)) } },
                  })
                }
              />
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
