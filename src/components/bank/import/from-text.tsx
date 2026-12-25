"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Bank } from "@/lib/bank";
import { textBlocks, type Picture } from "@/lib/import/blocks";
import { assetKey, withoutImported } from "@/lib/import/text";
import { readStore, writeStore } from "@/lib/storage";
import { cn } from "@/lib/utils";
import { shrink } from "./from-sheet";
import { Review } from "./review";

/** ¦ là chỗ con trỏ, hoặc chỗ đặt phần đang chọn. */
const SNIPPETS = [
  ["Trắc nghiệm", "\n@tn ¦\n@a \n@b* \n@c \n@d \n"],
  ["Đúng sai", "\n@ds ¦\n@a* \n@b \n@c \n@d \n"],
  ["Trả lời ngắn", "\n@tln ¦\n@da \n"],
  ["Nhóm", "\n@nhom ¦\n\n@tn \n@a* \n@b \n\n@het\n"],
  ["Chương", "\n@chuong ¦\n"],
  ["Mức độ", "\n@muc ¦\n"],
  ["Công thức", "$¦$"],
  ["Bảng", "\n@bang\n¦ | \n | \n\n"],
  ["Hình ảnh", "\n@hinh ¦\n"],
  ["Giải thích", "\n@gt ¦\n"],
];
const TAG_HELP = [
  ["@tn", "Câu trắc nghiệm. Đề bài ghi ngay sau thẻ hoặc ở các dòng dưới"],
  ["@ds", "Câu đúng sai"],
  ["@tln", "Câu trả lời ngắn"],
  ["@a, @b … @j", "Phương án hoặc ý. Thêm * nếu đúng: @b*"],
  ["@da 2,457", "Đáp án của câu trả lời ngắn"],
  ["@cx 3", "Chấm chính xác, đủ 3 chữ số sau dấu phẩy"],
  ["@td 2", "Chấm tự do, làm tròn đến 2 chữ số. Không ghi thì so đúng giá trị"],
  ["@gt", "Giải thích"],
  ["@kt", "Không trộn phương án của câu này"],
  ["@hinh ten.png | mô tả", "Hình ảnh"],
  ["@bang", "Bảng: mỗi dòng một hàng, ô ngăn bằng | hoặc dán thẳng từ Excel, hết bảng thì để một dòng trống"],
  ["$…$ và @ct", "Công thức trong dòng, và công thức đứng riêng"],
  ["@nhom … @het", "Các câu chung một đoạn đề"],
  ["@chuong Tên", "Chương cho mọi câu từ đây trở xuống"],
  ["@muc 1 đến 5", "Mức độ cho mọi câu từ đây trở xuống"],
  ["\\@", "Dấu @ ở đầu dòng mà không phải thẻ"],
];
const EXAMPLE = String.raw`@chuong Hàm số
@muc 2

@tn Hàm số $y = x^2$ đồng biến trên khoảng nào?
@a $(-\infty; 0)$
@b* $(0; +\infty)$
@c $(-1; 1)$
@d $(-\infty; +\infty)$
@gt Ta có $y' = 2x$, dương khi $x > 0$.
`;

export function FromText({
  bank,
  onDone,
  onStart,
}: {
  bank: Bank;
  onDone: (text: string) => void;
  onStart: () => void;
}) {
  const draftKey = `import-draft:${bank.id}`;
  const [source, setSource] = useState(() => readStore<string>(draftKey) ?? "");
  const [settled, setSettled] = useState(source);
  const [pictures, setPictures] = useState<ReadonlyMap<string, Picture>>(new Map());
  const [added, setAdded] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const { blocks, errors } = useMemo(() => textBlocks(settled, pictures), [settled, pictures]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(source);
      writeStore(draftKey, source || null);
    }, 300);
    return () => clearTimeout(timer);
  }, [source, draftKey]);

  function select(start: number, end: number) {
    box.current!.focus();
    box.current!.setSelectionRange(start, end);
  }
  function insert(snippet: string) {
    const { selectionStart: start, selectionEnd: end } = box.current!;
    const before = source.slice(0, start);
    if (snippet.startsWith("\n") && (!before || before.endsWith("\n"))) snippet = snippet.slice(1);
    const [head, tail] = snippet.split("¦");
    flushSync(() => setSource(before + head + source.slice(start, end) + tail + source.slice(end)));
    select(start + head.length, end + head.length);
  }
  function goTo(line: number) {
    const lines = source.split("\n");
    const start = lines.slice(0, line - 1).reduce((sum, text) => sum + text.length + 1, 0);
    select(start, start + (lines[line - 1] ?? "").length);
    const { lineHeight } = getComputedStyle(box.current!);
    box.current!.scrollTop = Math.max(0, (line - 4) * parseFloat(lineHeight));
    box.current!.scrollIntoView({ block: "nearest" });
  }
  async function addPictures(files: File[]) {
    if (!files.length) return;
    setAdded("Đang thu nhỏ ảnh…");
    const next = new Map<string, Picture>();
    for (const file of files) next.set(assetKey(file.name), await shrink(file));
    setPictures((old) => new Map([...old, ...next]));
    setAdded(`Đã thêm. Chèn bằng: ${files.map((file) => `@hinh ${file.name}`).join(", ")}`);
  }

  return (
    <div className="grid items-start gap-5 min-[1000px]:grid-cols-2">
      <section aria-label="Soạn văn bản" className="min-w-0 min-[1000px]:sticky min-[1000px]:top-4">
        <div role="group" aria-label="Chèn thẻ" className="mb-2.5 flex flex-wrap gap-1.5">
          {SNIPPETS.map(([name, snippet]) => (
            <Button key={name} variant="outline" className="px-3.5 text-sm" onClick={() => insert(snippet)}>
              {name}
            </Button>
          ))}
        </div>
        <label htmlFor="import-source" className="mb-1.5 block text-muted-foreground">
          Dấu * sau chữ cái là đáp án đúng hoặc ý đúng.
        </label>
        <Textarea
          id="import-source"
          ref={box}
          value={source}
          onChange={(e) => {
            onStart();
            setSource(e.target.value);
          }}
          spellCheck={false}
          placeholder={EXAMPLE}
          className="field-sizing-fixed h-[60dvh] min-h-80 font-mono text-[15px]/6"
        />
        <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
          <label
            className={cn(
              buttonVariants({ variant: "outline" }),
              "cursor-pointer has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
            )}
          >
            Thêm file ảnh
            <input
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={(e) => {
                addPictures([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
          </label>
          {!source && (
            <Button variant="ghost" onClick={() => setSource(EXAMPLE)}>
              Dùng ví dụ
            </Button>
          )}
          <p role="status" className="min-w-0 text-sm wrap-anywhere text-muted-foreground empty:hidden">
            {added}
          </p>
        </div>
        <details className="mt-2.5">
          <summary className="min-h-11 cursor-pointer py-2.5 font-semibold">Danh sách thẻ</summary>
          <dl className="divide-y rounded-[14px] border bg-card px-4 text-sm">
            {TAG_HELP.map(([tag, help]) => (
              <div key={tag} className="grid gap-x-4 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
                <dt className="font-mono text-ring">{tag}</dt>
                <dd>{help}</dd>
              </div>
            ))}
          </dl>
        </details>
      </section>
      <section aria-label="Xem trước" className="min-w-0">
        {settled.trim() ? (
          <Review
            bank={bank}
            blocks={blocks}
            errors={errors}
            pictures={pictures}
            pending={settled !== source}
            onLine={goTo}
            onImported={(cards, text) => {
              const gone = new Set(cards.map((card) => card.question!.line));
              for (const { group, cards } of blocks)
                if (group && cards.every((card) => gone.has(card.question!.line))) gone.add(group.line);
              const left = blocks.flatMap((b) => b.cards).length > cards.length;
              const next = left ? withoutImported(settled, gone) : "";
              setSource(next);
              setSettled(next);
              writeStore(draftKey, next || null); // không chờ, vì tải lại trang ngay thì câu đã nhập sẽ hiện lại
              onDone(left ? `${text} Các câu còn lại vẫn ở ô soạn.` : text);
            }}
          />
        ) : (
          <p className="rounded-[18px] border bg-card p-5 text-muted-foreground">
            Câu hỏi hiện ở đây khi bạn gõ. Bấm “Trắc nghiệm” để thêm câu đầu tiên. Nội dung được giữ trên trình duyệt này.
          </p>
        )}
      </section>
    </div>
  );
}
