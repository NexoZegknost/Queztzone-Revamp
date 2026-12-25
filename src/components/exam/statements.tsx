"use client";

import { useId } from "react";
import { Content } from "@/components/content";
import type { Option } from "@/lib/api";
import { statementLetter } from "@/lib/layout";
import { cn } from "@/lib/utils";

/** Bấm lại lựa chọn đang có thì bỏ chọn ý đó. */
export function toggleStatement(chosen: Record<string, boolean>, id: string, value: boolean) {
  const { [id]: old, ...rest } = chosen;
  return old === value ? rest : { ...rest, [id]: value };
}

/** Các ý của câu đúng sai. */
export function Statements({
  statements,
  chosen,
  onChange,
  disabled,
  paper,
  labelledBy,
}: {
  statements: Option[];
  chosen: Record<string, boolean>;
  onChange: (chosen: Record<string, boolean>) => void;
  disabled: boolean;
  paper: boolean;
  labelledBy: string;
}) {
  const name = useId();
  return (
    <div role="group" aria-labelledby={labelledBy} className={cn("grid grid-cols-[minmax(0,1fr)]", !paper && "gap-3")}>
      {statements.map(({ id, text }, i) => (
        <div
          key={id}
          data-source={id}
          role="group"
          aria-labelledby={`${name}-${id}`}
          className={cn(
            "flex gap-x-4 gap-y-2.5",
            paper
              ? "items-start py-1"
              : "rounded-[14px] border bg-card px-4 py-3 max-sm:flex-col sm:min-h-15 sm:items-center",
          )}
        >
          <div id={`${name}-${id}`} className="flex min-w-0 flex-1 items-baseline gap-2">
            <span className="font-bold">{statementLetter(i)})</span>
            <Content text={text} className="min-w-0 flex-1" />
          </div>
          <div className={cn("flex flex-none", paper ? "gap-1.5" : "gap-2")}>
            {[true, false].map((value) => (
              <button
                key={String(value)}
                type="button"
                disabled={disabled}
                aria-pressed={chosen[id] === value}
                aria-label={value ? "Đúng" : "Sai"}
                onClick={() => onChange(toggleStatement(chosen, id, value))}
                className={cn(
                  "outline-ring focus-visible:outline-2 focus-visible:outline-offset-2",
                  paper
                    ? "size-7 rounded-full border border-[#6b6b6b] pointer-coarse:size-9 text-sm font-bold aria-pressed:border-[#141414] aria-pressed:bg-[#141414] aria-pressed:text-white"
                    : "h-11 flex-1 rounded-lg border bg-card px-4 font-semibold not-disabled:not-aria-pressed:hover:border-input aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground sm:min-w-19",
                )}
              >
                {paper ? (value ? "Đ" : "S") : value ? "Đúng" : "Sai"}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
