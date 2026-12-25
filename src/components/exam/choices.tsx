"use client";

import { CheckIcon } from "lucide-react";
import { memo, useId, useLayoutEffect, useRef, useState } from "react";
import { Content } from "@/components/content";
import type { Question } from "@/lib/api";
import { choiceGrid, columnChoices, letter } from "@/lib/layout";
import { cn } from "@/lib/utils";

const GAP = 12;
const IMAGE_WIDTH = 150;

/** Số cột nhiều nhất mà mọi đáp án vẫn nằm trọn trên một dòng, đo theo độ rộng thật. */
function useColumns(count: number) {
  const box = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(1);

  useLayoutEffect(() => {
    const element = box.current!;
    let measured = 0;
    const measure = () => {
      measured = element.clientWidth;
      if (!measured) return; // đang ẩn
      element.classList.add("measuring");
      const widths = [...element.children].map((child) =>
        child.querySelector("img") ? IMAGE_WIDTH : child.getBoundingClientRect().width,
      );
      element.classList.remove("measuring");
      const needed = Math.ceil(Math.max(...widths));
      setColumns(
        columnChoices(count).find((n) => (measured - GAP * (n - 1)) / n >= needed) ?? 1,
      );
    };
    const observer = new ResizeObserver(() => {
      if (element.clientWidth !== measured) measure();
    });
    measure();
    observer.observe(element);
    document.fonts.addEventListener("loadingdone", measure);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", measure);
    };
  }, [count]);

  return { box, columns };
}

export const Choices = memo(function Choices({
  content: { options, multiple },
  selected,
  onChange,
  disabled,
  paper,
  labelledBy,
}: {
  content: Extract<Question, { type: "multiple_choice" }>["content"];
  selected: string[];
  onChange: (selected: string[]) => void;
  disabled: boolean;
  paper: boolean;
  labelledBy: string;
}) {
  const { box, columns } = useColumns(options.length);
  const name = useId();
  const { tracks, span } = choiceGrid(options.length, columns);

  return (
    <div
      ref={box}
      role={multiple ? "group" : "radiogroup"}
      aria-labelledby={labelledBy}
      className="grid"
      style={{ columnGap: GAP, rowGap: paper ? 0 : GAP, gridTemplateColumns: `repeat(${tracks}, minmax(0, 1fr))` }}
    >
      {options.map((option, i) => {
        const checked = selected.includes(option.id);
        return (
          <label
            key={option.id}
            data-source={option.id}
            style={{ gridColumn: `span ${span(i)}` }}
            className={cn(
              "relative flex items-center",
              disabled ? "cursor-default" : "cursor-pointer",
              paper
                ? "min-h-10 gap-2 py-1"
                : "min-h-15 gap-3.5 rounded-[14px] border bg-card py-2.5 pr-4 pl-3 outline-ring has-checked:border-ring has-checked:bg-accent has-checked:ring-1 has-checked:ring-ring has-focus-visible:outline-2 has-focus-visible:outline-offset-2 not-has-checked:hover:border-input",
            )}
          >
            <input
              type={multiple ? "checkbox" : "radio"}
              name={name}
              className="peer sr-only"
              checked={checked}
              disabled={disabled}
              onChange={() =>
                onChange(
                  !multiple
                    ? [option.id]
                    : checked
                      ? selected.filter((id) => id !== option.id)
                      : [...selected, option.id],
                )
              }
              // Trên đề giấy, bấm lại đáp án đang chọn để bỏ.
              onClick={() => paper && !multiple && checked && onChange([])}
            />
            <span
              className={cn(
                "grid flex-none place-items-center font-bold",
                paper
                  ? "size-7 rounded-full border-[1.5px] border-transparent peer-checked:border-[#141414] peer-checked:bg-[#141414] peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-not-disabled:peer-not-checked:hover:border-[#6b6b6b]"
                  : "size-9 rounded-lg bg-secondary peer-checked:bg-primary peer-checked:text-primary-foreground",
              )}
            >
              {letter(i)}
            </span>
            <Content inline text={option.text} className="min-w-0" />
            {multiple && !paper && (
              <span
                aria-hidden
                className="ml-auto grid size-5.5 flex-none place-items-center rounded-md border border-input text-transparent peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground"
              >
                <CheckIcon className="size-4" strokeWidth={3} />
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
});
