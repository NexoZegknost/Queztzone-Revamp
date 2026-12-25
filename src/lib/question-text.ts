// Tìm và ghi công thức, bảng trong Markdown của câu hỏi, kèm vị trí để trình soạn sửa đúng chỗ.

export type Formula = { tex: string; block: boolean; start: number; end: number };
export type Table = { grid: string[][]; start: number; end: number };

type Block =
  | ({ kind: "math" } & Omit<Formula, "block">)
  | ({ kind: "table" } & Table)
  | { kind: "text"; text: string; start: number; end: number };

function cellsOf(line: string) {
  const cells = [""];
  const text = line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "");
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\" && i + 1 < text.length) cells[cells.length - 1] += text[i] + text[++i];
    else if (text[i] === "|") cells.push("");
    else cells[cells.length - 1] += text[i];
  }
  return cells.map((cell) => cell.trim());
}

function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  let at = 0;
  const lines = text.split("\n").map((line) => {
    const start = at;
    at += line.length + 1;
    return { line, start, end: start + line.length };
  });
  for (let i = 0; i < lines.length; i++) {
    const { line, start, end } = lines[i];
    if (!line.trim()) continue;
    if (line.trim() === "$$") {
      let j = i + 1;
      while (j < lines.length && lines[j].line.trim() !== "$$") j++;
      const tex = lines.slice(i + 1, j).map((l) => l.line).join("\n");
      blocks.push({ kind: "math", tex, start, end: lines[Math.min(j, lines.length - 1)].end });
      i = j;
      continue;
    }
    const rule = lines[i + 1]?.line ?? "";
    if (line.includes("|") && rule.includes("|") && /^\s*\|?\s*:?-+[-:|\s]*$/.test(rule)) {
      let j = i + 2;
      while (j < lines.length && lines[j].line.includes("|")) j++;
      const head = cellsOf(line);
      const rows = lines.slice(i + 2, j).map((l) => {
        const cells = cellsOf(l.line);
        return head.map((_, column) => cells[column] ?? "");
      });
      blocks.push({ kind: "table", grid: [head, ...rows], start, end: lines[j - 1].end });
      i = j - 1;
      continue;
    }
    const previous = blocks.at(-1);
    if (previous?.kind === "text" && previous.end + 1 === start) {
      previous.text += "\n" + line;
      previous.end = end;
    } else blocks.push({ kind: "text", text: line, start, end });
  }
  return blocks;
}

const INLINE_MATH = /\\[$|]|\$([^$]+)\$/g;

/** Mọi công thức theo thứ tự đọc. Công thức trong bảng kèm cả bảng thay cho vị trí riêng. */
export function formulasIn(text: string): (Formula | { tex: string; table: Table })[] {
  return blocksOf(text).flatMap((block): (Formula | { tex: string; table: Table })[] => {
    if (block.kind === "math") return [{ tex: block.tex, block: true, start: block.start, end: block.end }];
    if (block.kind === "table") {
      return block.grid.flat().flatMap((cell) =>
        [...cell.matchAll(INLINE_MATH)].filter((m) => m[1]).map((m) => ({ tex: m[1], table: block })),
      );
    }
    return [...block.text.matchAll(INLINE_MATH)].filter((m) => m[1]).map((m) => {
      const start = block.start + m.index;
      return { tex: m[1], block: false, start, end: start + m[0].length };
    });
  });
}

/** Công thức bao quanh phần đang chọn. */
export function formulaAt(text: string, start: number, end: number) {
  return formulasIn(text).find((f): f is Formula => "start" in f && f.start <= start && f.end >= end);
}

export function tableAt(text: string, position: number): Table | undefined {
  const table = blocksOf(text).find((b) => b.kind === "table" && b.start <= position && b.end >= position);
  return table?.kind === "table" ? table : undefined;
}

/** Dấu | cắt ô kể cả trong công thức, còn \| ở đó lại hiện thành hai vạch. */
function safeCell(cell: string) {
  return cell
    .trim()
    .replace(/\s*\n\s*/g, " ")
    .replace(/\$[^$]+\$/g, (tex) => tex.replace(/\\\|/g, "\\Vert ").replace(/\|/g, "\\vert "))
    .replace(/(^|[^\\])\|/g, "$1\\|");
}

export function tableToMarkdown(grid: string[][]) {
  const rows = grid.map((row) => `| ${row.map(safeCell).join(" | ")} |`);
  return [rows[0], `|${"---|".repeat(grid[0].length)}`, ...rows.slice(1)].join("\n");
}

/** Các ô chép từ Excel, Google Sheets hoặc Word. */
export function gridFromTabs(text: string) {
  const rows = text.replace(/\s+$/, "").split(/\r?\n/).map((row) => row.split("\t"));
  const width = Math.max(...rows.map((row) => row.length));
  return rows.map((row) => [...row, ...Array<string>(width - row.length).fill("")]);
}

/** Thay một phần văn bản. Khối đứng riêng thì cách phần trước và sau bằng dòng trống. */
export function splice(text: string, start: number, end: number, insert: string, block: boolean) {
  let before = text.slice(0, start);
  let after = text.slice(end);
  if (block) {
    before = before.trimEnd();
    after = after.trimStart();
    if (before) before += "\n\n";
    if (after) after = "\n\n" + after;
  }
  return { text: before + insert + after, caret: (before + insert).length };
}

/** Lời nhắc như "đáp án C", sẽ sai khi bài kiểm tra trộn đáp án. */
export function choiceMention(text: string) {
  const byLetter =
    /(?:câu|đáp án|phương án|ý|cả) [A-J](?![\p{L}\d])(?:(?:,| và| hoặc) [A-J](?![\p{L}\d]))*/iu;
  const byPlace = /(?:đáp án|phương án|ý|câu)(?: \p{L}+)? (?:ở )?(?:trên|dưới)(?!\p{L})/iu;
  return (text.match(byLetter) ?? text.match(byPlace))?.[0] ?? "";
}

/** Nội dung gọn trong vài dòng cho danh sách câu hỏi: bảng và hình chỉ còn tên, chỗ trống [[1]] thành (1)…. */
export function summary(text: string) {
  return blocksOf(text)
    .map((block) =>
      block.kind === "math" ? `$${block.tex.replace(/\n/g, " ")}$` : block.kind === "table" ? "[Bảng]" : block.text,
    )
    .join(" ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (image, alt) => {
      const kind = image.includes("](/audio/") ? "File nghe" : "Hình";
      return alt ? `[${kind}: ${alt}]` : `[${kind}]`;
    })
    .replace(/\[\[([1-9]|10)\]\]/g, "($1)…");
}
