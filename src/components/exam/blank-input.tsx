import { cn } from "@/lib/utils";

/** Ô điền nằm ngay trong đề. */
export function BlankInput({
  id,
  text,
  onChange,
  disabled,
  paper,
}: {
  id: string;
  text: string;
  onChange: (text: string) => void;
  disabled: boolean;
  paper: boolean;
}) {
  return (
    <input
      aria-label={`Chỗ trống ${id}`}
      placeholder={`(${id})`}
      value={text}
      disabled={disabled}
      autoComplete="off"
      autoCapitalize="off"
      spellCheck={false}
      maxLength={100}
      onChange={(event) => onChange(event.target.value)}
      className={cn(
        "mx-0.5 field-sizing-content max-w-full min-w-24 border-b-2 border-input px-2 text-center font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground focus-visible:border-ring",
        paper ? "h-8 bg-transparent" : "h-10 rounded-t-lg bg-secondary focus-visible:bg-accent",
      )}
    />
  );
}
