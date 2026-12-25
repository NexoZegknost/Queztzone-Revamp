import { useId } from "react";
import { Content } from "@/components/content";
import { NativeSelect } from "@/components/ui/native-select";
import type { Option } from "@/lib/api";
import { letter } from "@/lib/layout";
import { cn } from "@/lib/utils";

/** Vế phải có chữ cái, mỗi vế trái chọn một chữ. Dùng được bằng bàn phím và không cần kéo thả. */
export function Matching({
  content: { left, right },
  pairs,
  onChange,
  disabled,
  paper,
  labelledBy,
}: {
  content: { left: Option[]; right: Option[] };
  pairs: Record<string, string>;
  onChange: (pairs: Record<string, string>) => void;
  disabled: boolean;
  paper: boolean;
  labelledBy: string;
}) {
  const name = useId();
  const row = cn("flex items-center gap-3", paper ? "py-1" : "min-h-15 rounded-[14px] border bg-card px-4 py-2.5");
  return (
    <div role="group" aria-labelledby={labelledBy} className="grid items-start gap-x-6 gap-y-4 sm:grid-cols-2">
      <ol className={cn("grid grid-cols-[minmax(0,1fr)]", !paper && "gap-2.5")}>
        {left.map(({ id, text }, i) => (
          <li key={id} data-source={id} className={row}>
            <div id={`${name}-${id}`} className="flex min-w-0 flex-1 items-baseline gap-2">
              <b>{i + 1}.</b>
              <Content text={text} className="min-w-0 flex-1" />
            </div>
            <NativeSelect
              aria-label={`Vế nối với mục ${i + 1}`}
              aria-describedby={`${name}-${id}`}
              value={pairs[id] ?? ""}
              disabled={disabled}
              onChange={(event) => {
                const next = { ...pairs, [id]: event.target.value };
                if (!event.target.value) delete next[id];
                onChange(next);
              }}
              className={cn("w-19 flex-none font-bold", paper && "h-9 font-sans", pairs[id] && !paper && "border-primary bg-accent")}
            >
              <option value="">…</option>
              {right.map((option, n) => (
                <option key={option.id} value={option.id}>
                  {letter(n)}
                </option>
              ))}
            </NativeSelect>
          </li>
        ))}
      </ol>
      <ul className={cn("grid grid-cols-[minmax(0,1fr)]", !paper && "gap-2.5")}>
        {right.map(({ id, text }, n) => (
          <li key={id} data-source={id} className={cn(row, !paper && "border-dashed")}>
            <div className="flex min-w-0 flex-1 items-baseline gap-2">
              <b>{letter(n)}.</b>
              <Content text={text} className="min-w-0 flex-1" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
