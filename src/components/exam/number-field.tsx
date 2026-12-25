"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { flipSign, isNumber } from "@/lib/answer";
import type { Question } from "@/lib/api";
import { cn } from "@/lib/utils";

type Content = Extract<Question, { type: "numeric" }>["content"];

/** Ví dụ luôn là số 98, không bao giờ lấy từ đáp án. */
function numberHint({ exact, decimals }: Content) {
  if (!exact) return "Ghi một số. Dùng dấu phẩy hoặc dấu chấm đều được.";
  if (!decimals) return "Làm tròn đến số nguyên.";
  return `Làm tròn đến ${decimals} chữ số sau dấu phẩy và ghi đủ, ví dụ 98,${"0".repeat(decimals)}. Dùng dấu phẩy hoặc dấu chấm đều được.`;
}

/** Ô trả lời ngắn. `label`: bản thu gọn trên phiếu trả lời, không có câu hướng dẫn. */
export function NumberField({
  content,
  text,
  onChange,
  disabled,
  paper = false,
  labelledBy,
  label,
}: {
  content: Content;
  text: string;
  onChange: (text: string) => void;
  disabled: boolean;
  paper?: boolean;
  labelledBy?: string;
  label?: string;
}) {
  const hintId = useId();
  const [typing, setTyping] = useState(false);
  const bad = !typing && !["", "-"].includes(text) && !isNumber(text);
  const small = !!label;
  return (
    <div className="min-w-0 flex-1">
      <div className={cn("flex gap-2", !small && "max-w-90")}>
        <Input
          value={text}
          // Bàn phím số của iPhone không có dấu trừ, nên có thêm nút +/−.
          inputMode="decimal"
          autoComplete="off"
          maxLength={32}
          disabled={disabled}
          aria-label={label}
          aria-labelledby={labelledBy}
          aria-describedby={small ? undefined : hintId}
          aria-invalid={bad}
          onFocus={() => setTyping(true)}
          onBlur={() => setTyping(false)}
          onChange={(event) => onChange(event.target.value)}
          className={cn(
            "font-semibold tabular-nums",
            small ? "h-10 px-2.5 min-[900px]:h-8 pointer-fine:min-[900px]:text-sm" : !paper && "text-lg",
          )}
        />
        <Button
          type="button"
          variant="secondary"
          aria-label="Đổi dấu"
          disabled={disabled}
          onClick={() => onChange(flipSign(text))}
          className={cn("flex-none px-3", small ? "h-10 min-h-0 min-[900px]:h-8 min-[900px]:px-2" : "h-12")}
        >
          +/−
        </Button>
      </div>
      {!small && (
        <p id={hintId} className={cn("mt-2", paper ? "text-base italic" : "text-muted-foreground")}>
          {numberHint(content)}
        </p>
      )}
      {bad && (
        <p role="alert" className={cn("mt-1 font-medium text-destructive", small && "text-xs")}>
          {small ? "Chưa phải là số" : "Đây chưa phải là một số, nên câu này vẫn tính là chưa làm."}
        </p>
      )}
    </div>
  );
}
