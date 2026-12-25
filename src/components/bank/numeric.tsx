"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { decimalsOf, isNumber } from "@/lib/answer";
import type { Numeric } from "@/lib/bank";

const MAX_DECIMALS = 6;

/** Đáp án và cách chấm của câu trả lời ngắn. */
export function NumericFields({
  value: { content, answer },
  onChange,
}: {
  value: Numeric;
  onChange: (change: Partial<Pick<Numeric, "content" | "answer">>) => void;
}) {
  const errorId = useId();
  const { exact, decimals } = content;
  const bad = !!answer.value.trim() && !isNumber(answer.value);
  const way = (on: boolean, title: string, text: string) => (
    <label className="flex cursor-pointer items-start gap-3 rounded-[14px] border p-3.5 has-checked:border-ring has-checked:bg-accent">
      <input
        type="radio"
        name={errorId}
        checked={exact === on}
        onChange={() =>
          onChange({
            content: on
              ? { exact: true, decimals: decimals ?? Math.min(MAX_DECIMALS, decimalsOf(answer.value)) }
              : { exact: false, decimals: null },
          })
        }
        className="mt-1 size-5 flex-none accent-primary"
      />
      <span>
        <b className="block font-semibold">{title}</b>
        <span className="text-muted-foreground">{text}</span>
      </span>
    </label>
  );
  return (
    <div className="space-y-5">
      <div className="max-w-90">
        <label className="block">
          <span className="mb-1.5 block text-[17px] font-bold">Đáp án</span>
          <Input
            value={answer.value}
            autoComplete="off"
            maxLength={32}
            placeholder="Một số, ví dụ 2,4565"
            aria-invalid={bad}
            aria-describedby={bad ? errorId : undefined}
            onChange={(e) => onChange({ answer: { value: e.target.value } })}
          />
        </label>
        {bad && (
          <p id={errorId} className="mt-1.5 font-medium text-destructive">
            Đáp án phải là một số, không nhận phân số hay dấu ngăn cách hàng nghìn.
          </p>
        )}
      </div>
      <fieldset>
        <legend className="mb-1.5 text-[17px] font-bold">Cách chấm</legend>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {way(false, "Tự do", "Chỉ so giá trị. Đáp án 4 thì 4 và 4,0 đều đúng.")}
          {way(true, "Chính xác", "Phải ghi đủ số chữ số. Đáp án 1,5 lấy 3 chữ số thì phải ghi 1,500.")}
        </div>
      </fieldset>
      <label className="block max-w-90">
        <span className="mb-1.5 block text-[17px] font-bold">
          {exact ? "Số chữ số sau dấu phẩy" : "Làm tròn trước khi so"}
        </span>
        <NativeSelect
          value={decimals ?? ""}
          onChange={(e) => onChange({ content: { exact, decimals: e.target.value ? Number(e.target.value) : null } })}
        >
          {!exact && <option value="">Không làm tròn</option>}
          {Array.from({ length: MAX_DECIMALS + 1 }, (_, n) => (
            <option key={n} value={n}>
              {n ? `${n} chữ số` : "Số nguyên"}
            </option>
          ))}
        </NativeSelect>
      </label>
    </div>
  );
}
