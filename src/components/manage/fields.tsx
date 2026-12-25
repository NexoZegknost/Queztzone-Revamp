import { useEffect, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export const card = "rounded-[18px] border bg-card p-4.5 sm:p-5.5";
export const textLink = "font-semibold text-ring underline underline-offset-4";

export function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className={cn("flex min-h-11 items-start gap-3 py-2", disabled ? "text-muted-foreground" : "cursor-pointer")}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-5 flex-none accent-primary"
      />
      <span>
        <span className="font-medium">{label}</span>
        {hint && <span className="block text-sm text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
}

/** Chọn một trong vài thẻ. off là lý do không chọn được. */
export function Cards<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
}: {
  legend: string;
  name: string;
  value: T;
  options: readonly { value: T; label: string; hint: string; off?: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 font-semibold">{legend}</legend>
      <div className="grid gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">
        {options.map((o) => (
          <label
            key={o.value}
            className="flex cursor-pointer gap-3 rounded-[14px] border border-input p-3.5 has-checked:border-ring has-checked:bg-accent has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-disabled:cursor-default has-disabled:text-muted-foreground"
          >
            <input
              type="radio"
              name={name}
              checked={value === o.value}
              disabled={!!o.off}
              onChange={() => onChange(o.value)}
              className="mt-0.5 size-5 flex-none accent-primary outline-none"
            />
            <span>
              <span className="font-semibold">{o.label}</span>
              <span className="block text-sm text-muted-foreground">{o.off ?? o.hint}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function NumberField({
  label,
  hint,
  value,
  onChange,
  step = 1,
  ...props
}: {
  label: string;
  hint?: ReactNode;
  value: number | null;
  onChange: (value: number | null) => void;
  step?: number | "any";
  placeholder?: string;
  required?: boolean;
  max?: number;
}) {
  return (
    <label className="block min-w-0 flex-[1_1_170px]">
      <span className="mb-1.5 block font-semibold">{label}</span>
      <Input
        type="number"
        inputMode={step === "any" ? "decimal" : "numeric"}
        min={0}
        step={step}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        {...props}
      />
      {hint && <span className="mt-1 block text-sm text-muted-foreground">{hint}</span>}
    </label>
  );
}

/** Hỏi lại khi rời trang mà còn nội dung chưa lưu. Trả về thuộc tính cho các Link trên trang. */
export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);
  return {
    onNavigate: (event: { preventDefault: () => void }) => {
      if (dirty && !confirm("Nội dung vừa sửa chưa được lưu. Rời trang này?")) event.preventDefault();
    },
  };
}

/** Thanh lưu luôn thấy ở cuối màn hình. */
export function SaveBar({ message, children }: { message?: { text: string; bad?: boolean }; children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-20 -mx-4 mt-6 flex flex-wrap items-center gap-2.5 border-t bg-background px-4 py-3">
      {children}
      <p role="status" className={cn("font-medium", message?.bad ? "text-destructive" : "text-success")}>
        {message?.text}
      </p>
    </div>
  );
}
