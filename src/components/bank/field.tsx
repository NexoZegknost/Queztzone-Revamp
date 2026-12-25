"use client";

import { HeadphonesIcon, ImageIcon, SigmaIcon, TableIcon } from "lucide-react";
import { useId, useRef, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { textMathError } from "@/lib/math";
import { formulaAt, formulasIn, gridFromTabs, splice, tableAt, tableToMarkdown } from "@/lib/question-text";
import { AudioPanel } from "./audio-panel";
import { FormulaPanel } from "./formula-panel";
import { ImagePanel } from "./image-panel";
import { TablePanel } from "./table-panel";

// Tên các ô. Ô của phương án mang id của phương án.
export const SHARED = "shared";
export const PROMPT = "prompt";
export const EXPLANATION = "explanation";

/** Khung soạn đang mở của một ô. start và end là phần văn bản sẽ được thay. */
export type OpenPanel = { field: string; start: number; end: number; editing: boolean } & (
  | { kind: "math"; tex: string; block: boolean }
  | { kind: "table"; grid?: string[][] }
  | { kind: "image"; file?: File }
  | { kind: "audio" }
);

/** Khung sửa công thức thứ n của ô, hoặc cả bảng chứa nó. */
export function panelForFormula(field: string, text: string, n: number): OpenPanel | null {
  const formula = formulasIn(text)[n];
  if (!formula) return null;
  if ("table" in formula) return { kind: "table", field, editing: true, ...formula.table };
  return { kind: "math", field, editing: true, ...formula };
}

export function Field({
  id,
  label,
  name = label,
  hint,
  rows = 1,
  value,
  onChange,
  panel,
  onPanel,
  tools,
  warning,
}: {
  id: string;
  label?: ReactNode;
  /** Tên cho trình đọc màn hình khi không hiện nhãn. */
  name?: ReactNode;
  hint: string;
  rows?: number;
  value: string;
  onChange: (value: string) => void;
  panel: OpenPanel | null;
  onPanel: (panel: OpenPanel | null) => void;
  tools?: ReactNode;
  warning?: ReactNode;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  const inputId = useId();
  const open = panel?.field === id ? panel : null;
  const error = textMathError(value);
  const hasAudio = [SHARED, PROMPT, EXPLANATION].includes(id);

  function insert(markdown: string, block: boolean, start: number, end: number) {
    const { text, caret } = splice(value, start, end, markdown, block);
    flushSync(() => {
      onChange(text);
      onPanel(null);
    });
    box.current!.focus();
    box.current!.setSelectionRange(caret, caret);
  }
  function openPanel(kind: OpenPanel["kind"], file?: File) {
    const { selectionStart: start, selectionEnd: end } = box.current!;
    const at = { field: id, start, end, editing: false };
    if (kind === "audio") return onPanel({ ...at, kind });
    if (kind === "image") return onPanel({ ...at, kind, file });
    if (kind === "table") {
      const table = tableAt(value, start);
      return onPanel(table ? { ...at, ...table, kind, editing: true } : { ...at, kind });
    }
    const formula = formulaAt(value, start, end);
    onPanel(formula ? { ...at, ...formula, kind, editing: true } : { ...at, kind, tex: value.slice(start, end), block: false });
  }
  const close = () => {
    flushSync(() => onPanel(null));
    box.current!.focus();
  };
  const props = open && {
    editing: open.editing,
    onClose: close,
    onDone: (markdown: string, block: boolean) => insert(markdown, block, open.start, open.end),
  };

  const tool = (kind: OpenPanel["kind"], text: string, Icon: typeof SigmaIcon, hidden = false) => (
    <Button
      hidden={hidden}
      variant="ghost"
      aria-label={text}
      title={text}
      aria-expanded={open?.kind === kind}
      onClick={() => (open?.kind === kind ? close() : openPanel(kind))}
      className="rounded-lg px-2 text-[15px]"
    >
      <Icon aria-hidden className="size-4.5 text-ring" />
      <span className="max-sm:hidden">{text}</span>
    </Button>
  );

  return (
    <div data-field={id} className="min-w-0">
      {label && (
        <label htmlFor={inputId} className="mb-1.5 block text-[17px] font-bold">
          {label}
        </label>
      )}
      <div className="overflow-hidden rounded-xl border border-input bg-card focus-within:border-ring">
        <textarea
          id={inputId}
          ref={box}
          aria-label={typeof name === "string" ? name : undefined}
          aria-invalid={!!error}
          rows={rows}
          placeholder={hint}
          value={value}
          // Khung soạn nhớ vị trí trong văn bản, nên không sửa văn bản khi khung còn mở.
          readOnly={!!open}
          onChange={(e) => onChange(e.target.value)}
          onPaste={(e) => {
            if (open) return;
            const file = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
            const text = e.clipboardData.getData("text/plain");
            // Excel và Word chép kèm cả ảnh của vùng ô, nên xét bảng trước.
            if (text.includes("\t")) {
              e.preventDefault();
              insert(tableToMarkdown(gridFromTabs(text)), true, e.currentTarget.selectionStart, e.currentTarget.selectionEnd);
            } else if (file && !text) {
              e.preventDefault();
              openPanel("image", file);
            }
          }}
          className={cn(
            "field-sizing-content block w-full resize-y bg-transparent px-3.5 py-2.5 outline-none placeholder:text-muted-foreground read-only:text-muted-foreground",
            // Safari không tính chữ gợi ý vào chiều cao, nên gợi ý hai dòng bị cắt.
            rows > 1 && "min-h-[calc(2lh+1.25rem)]",
          )}
        />
        <div className="flex flex-wrap items-center border-t bg-muted px-1">
          {tool("math", "Công thức", SigmaIcon)}
          {tool("table", "Bảng", TableIcon)}
          {tool("image", "Hình ảnh", ImageIcon)}
          {/* Phương án nằm trong nhãn bấm được, nên không đặt trình phát ở đó. */}
          {tool("audio", "File nghe", HeadphonesIcon, !hasAudio)}
          {tools}
        </div>
      </div>
      {error && <p className="mt-1.5 font-medium text-destructive">{error}</p>}
      {open?.kind === "math" && <FormulaPanel key={open.start} {...open} {...props!} />}
      {open?.kind === "table" && <TablePanel key={open.start} {...open} {...props!} />}
      {open?.kind === "image" && <ImagePanel {...open} {...props!} />}
      {open?.kind === "audio" && <AudioPanel {...props!} />}
      {warning}
    </div>
  );
}
