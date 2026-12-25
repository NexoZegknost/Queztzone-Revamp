"use client";

import { ArrowDownIcon, ArrowUpIcon, PlusIcon, XIcon } from "lucide-react";
import { useRef } from "react";
import { Content } from "@/components/content";
import { Button } from "@/components/ui/button";
import type { Option } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Đổi chỗ mục thứ i với mục thứ j. */
export function swap<T>(list: T[], i: number, j: number) {
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Bấm từng mục theo thứ tự muốn xếp, rồi chỉnh bằng mũi tên. */
export function Ordering({
  items,
  order,
  onChange,
  disabled,
  paper,
  labelledBy,
}: {
  items: Option[];
  order: string[];
  onChange: (order: string[]) => void;
  disabled: boolean;
  paper: boolean;
  labelledBy: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const rest = items.filter(({ id }) => !order.includes(id));
  const text = (id: string) => items.find((item) => item.id === id)?.text ?? "";
  // Nút vừa bấm biến mất hoặc đổi chỗ, nên đưa con trỏ bàn phím về khung.
  function move(next: string[]) {
    onChange(next);
    box.current?.focus();
  }
  const row = cn("flex items-center gap-2", paper ? "py-0.5" : "min-h-14 rounded-[14px] border px-4 py-1.5");
  return (
    <div ref={box} tabIndex={-1} role="group" aria-labelledby={labelledBy} className="space-y-4 outline-none">
      {order.length > 0 && (
        <div>
          <p className="mb-1.5 font-semibold">Thứ tự của bạn</p>
          <ol className={cn("grid grid-cols-[minmax(0,1fr)]", !paper && "gap-2")}>
            {order.map((id, i) => (
              <li key={id} className={cn(row, !paper && "border-primary bg-accent")}>
                <b className="w-6 flex-none">{i + 1}.</b>
                <Content text={text(id)} className="min-w-0 flex-1" />
                {(
                  [
                    ["Đưa lên", ArrowUpIcon, i - 1],
                    ["Đưa xuống", ArrowDownIcon, i + 1],
                    ["Bỏ ra", XIcon, i],
                  ] as const
                ).map(([label, Icon, to]) => (
                  <Button
                    key={label}
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`${label} mục thứ ${i + 1}`}
                    disabled={disabled || to < 0 || to >= order.length}
                    onClick={() => (to === i ? move(order.filter((other) => other !== id)) : onChange(swap(order, i, to)))}
                    className={cn("flex-none", paper && "size-9 min-h-0")}
                  >
                    <Icon aria-hidden className="size-5" />
                  </Button>
                ))}
              </li>
            ))}
          </ol>
        </div>
      )}
      {rest.length > 0 && (
        <div>
          <p className={cn("mb-1.5", paper ? "italic" : "text-muted-foreground")}>
            {order.length ? "Bấm mục tiếp theo." : "Bấm các mục theo thứ tự, mục đầu tiên trước."}
          </p>
          <ul className={cn("grid grid-cols-[minmax(0,1fr)]", !paper && "gap-2")}>
            {rest.map(({ id, text }) => (
              <li key={id} data-source={id}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => move([...order, id])}
                  className={cn(
                    row,
                    "w-full bg-card text-left outline-ring not-disabled:hover:border-input focus-visible:outline-2",
                    paper && "bg-transparent",
                  )}
                >
                  <PlusIcon aria-hidden className="size-4.5 flex-none text-ring" />
                  <Content inline text={text} className="min-w-0 flex-1" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
