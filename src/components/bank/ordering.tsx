"use client";

import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { swap } from "@/components/exam/ordering";
import { Button } from "@/components/ui/button";
import { newOption, type Ordering } from "@/lib/bank";
import { Field, type OpenPanel } from "./field";

const MAX_ITEMS = 10;

/** Các mục theo đúng thứ tự. */
export function OrderingFields({
  value: { content, answer },
  onChange,
  panel,
  onPanel,
}: {
  value: Ordering;
  onChange: (change: Partial<Pick<Ordering, "content" | "answer">>) => void;
  panel: OpenPanel | null;
  onPanel: (panel: OpenPanel | null) => void;
}) {
  const { items } = content;
  const { order } = answer;
  return (
    <div>
      <h2 className="text-[17px] font-bold">Các mục theo đúng thứ tự</h2>
      <p className="text-muted-foreground">Ghi từ trên xuống theo thứ tự đúng. Học sinh nhận được các mục đã xếp lẫn.</p>
      <ol className="mt-2 space-y-3">
        {order.map((id, i) => (
          <li key={id} className="flex items-start gap-2.5">
            <b className="w-6 flex-none pt-2.5 text-[17px]">{i + 1}.</b>
            <div className="min-w-0 flex-1">
              <Field
                id={id}
                name={`Mục ${i + 1}`}
                hint={`Mục ${i + 1}`}
                value={items.find((item) => item.id === id)?.text ?? ""}
                onChange={(text) =>
                  onChange({ content: { items: items.map((item) => (item.id === id ? { ...item, text } : item)) } })
                }
                panel={panel}
                onPanel={onPanel}
                tools={
                  <span className="ml-auto flex items-center">
                    {(
                      [
                        ["Đưa lên", ArrowUpIcon, i - 1],
                        ["Đưa xuống", ArrowDownIcon, i + 1],
                      ] as const
                    ).map(([label, Icon, to]) => (
                      <Button
                        key={label}
                        variant="ghost"
                        size="icon"
                        aria-label={`${label} mục ${i + 1}`}
                        disabled={to < 0 || to >= order.length}
                        onClick={() => onChange({ answer: { order: swap(order, i, to) } })}
                      >
                        <Icon aria-hidden className="size-4.5" />
                      </Button>
                    ))}
                    {order.length > 2 && (
                      <Button
                        variant="ghost"
                        aria-label={`Xóa mục ${i + 1}`}
                        onClick={() => {
                          if (panel?.field === id) onPanel(null);
                          onChange({
                            content: { items: items.filter((item) => item.id !== id) },
                            answer: { order: order.filter((other) => other !== id) },
                          });
                        }}
                        className="rounded-lg px-2 text-[15px] text-destructive"
                      >
                        Xóa
                      </Button>
                    )}
                  </span>
                }
              />
            </div>
          </li>
        ))}
      </ol>
      {order.length < MAX_ITEMS && (
        <Button
          variant="outline"
          className="mt-3 ml-8.5"
          onClick={() => {
            const item = newOption();
            onChange({ content: { items: [...items, item] }, answer: { order: [...order, item.id] } });
          }}
        >
          Thêm mục
        </Button>
      )}
    </div>
  );
}
