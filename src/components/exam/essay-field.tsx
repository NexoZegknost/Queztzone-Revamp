import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export const MAX_ESSAY = 10_000; // như server

export function EssayField({
  text,
  onChange,
  disabled,
  paper,
  labelledBy,
}: {
  text: string;
  onChange: (text: string) => void;
  disabled: boolean;
  paper: boolean;
  labelledBy: string;
}) {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return (
    <div>
      <Textarea
        aria-labelledby={labelledBy}
        rows={8}
        maxLength={MAX_ESSAY}
        placeholder="Viết bài làm ở đây"
        value={text}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className={cn("min-h-40", paper && "rounded-none bg-transparent font-paper")}
      />
      <p className="mt-1.5 text-sm text-muted-foreground">
        {words} chữ.{" "}
        {text.length > MAX_ESSAY * 0.9 && `Còn viết được ${MAX_ESSAY - text.length} ký tự. `}
        Giáo viên chấm câu này sau khi bạn nộp bài.
      </p>
    </div>
  );
}
