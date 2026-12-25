"use client";

import { XIcon } from "lucide-react";
import { useState, type ClipboardEvent } from "react";
import { Content } from "@/components/content";
import { Button } from "@/components/ui/button";
import { gridFromTabs, tableToMarkdown } from "@/lib/question-text";
import { cn } from "@/lib/utils";
import { Panel, PanelButtons } from "./panel";

const EMPTY = [
  ["", "", ""],
  ["", "", ""],
  ["", "", ""],
];

export function TablePanel({
  grid: initial,
  editing,
  onDone,
  onClose,
}: {
  grid?: string[][];
  editing: boolean;
  onDone: (markdown: string, block: boolean) => void;
  onClose: () => void;
}) {
  const [grid, setGrid] = useState(initial ?? EMPTY);
  const width = grid[0].length;
  const markdown = tableToMarkdown(grid);

  function paste(event: ClipboardEvent, row: number, column: number) {
    const text = event.clipboardData.getData("text/plain");
    if (!/[\t\n]/.test(text.trimEnd())) return;
    event.preventDefault();
    const cells = gridFromTabs(text);
    const rows = Math.max(grid.length, row + cells.length);
    const columns = Math.max(width, column + cells[0].length);
    setGrid(
      Array.from({ length: rows }, (_, r) =>
        Array.from({ length: columns }, (_, c) => cells[r - row]?.[c - column] ?? grid[r]?.[c] ?? ""),
      ),
    );
  }

  return (
    <Panel title={editing ? "Sửa bảng" : "Chèn bảng"} onClose={onClose}>
      <p className="text-muted-foreground">
        Hàng đầu là tiêu đề. Ô nào cũng gõ được công thức, ví dụ $x^2$. Có thể dán bảng từ Excel hoặc Word vào một ô.
      </p>
      <div className="overflow-x-auto p-1">
        <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${width}, minmax(90px, 1fr)) 44px` }}>
          {grid.map((cells, r) => [
            ...cells.map((cell, c) => (
              <input
                key={`${r}-${c}`}
                autoFocus={r === 0 && c === 0}
                aria-label={`Hàng ${r + 1}, cột ${c + 1}`}
                value={cell}
                onChange={(e) =>
                  setGrid(grid.map((row, i) => (i === r ? row.map((old, j) => (j === c ? e.target.value : old)) : row)))
                }
                onPaste={(e) => paste(e, r, c)}
                className={cn("h-11 min-w-0 rounded-md border border-input bg-card px-2 text-center", r === 0 && "font-semibold")}
              />
            )),
            <Remove
              key={`${r}-x`}
              label={`Xóa hàng ${r + 1}`}
              off={grid.length < 2}
              onClick={() => setGrid(grid.filter((_, i) => i !== r))}
            />,
          ])}
          {grid[0].map((_, c) => (
            <Remove
              key={c}
              label={`Xóa cột ${c + 1}`}
              off={width < 2}
              onClick={() => setGrid(grid.map((row) => row.filter((_, j) => j !== c)))}
            />
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2.5">
        <Button variant="outline" onClick={() => setGrid([...grid, Array(width).fill("")])}>
          Thêm hàng
        </Button>
        <Button variant="outline" onClick={() => setGrid(grid.map((row) => [...row, ""]))}>
          Thêm cột
        </Button>
      </div>
      <div>
        <div className="mb-1 font-semibold">Hiển thị</div>
        <Content text={markdown} />
      </div>
      <PanelButtons
        onClose={onClose}
        onDone={() => onDone(markdown, true)}
        off={grid.flat().every((cell) => !cell.trim())}
        verb={editing ? "Cập nhật" : "Chèn"}
      />
    </Panel>
  );
}

function Remove({ label, off, onClick }: { label: string; off: boolean; onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      disabled={off}
      onClick={onClick}
      className="justify-self-center text-destructive"
    >
      <XIcon />
    </Button>
  );
}
