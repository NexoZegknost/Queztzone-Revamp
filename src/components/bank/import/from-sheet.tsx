"use client";

import { useEffect, useMemo, useState, type DragEvent } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Bank } from "@/lib/bank";
import { toJpeg } from "@/lib/image";
import { sheetBlocks, type Picture } from "@/lib/import/blocks";
import { parseSheet, type Sheet } from "@/lib/import/sheet";
import { cn } from "@/lib/utils";
import { Note, Review } from "./review";

const TEMPLATES = [
  ["mau-cau-hoi.xlsx", "Excel (.xlsx)"],
  ["mau-cau-hoi-co-anh.zip", "Có ảnh (.zip)"],
  ["mau-cau-hoi.csv", "CSV"],
];

/** Ảnh hỏng vẫn được giữ lại để báo đúng câu dùng ảnh đó. */
export async function shrink(image: Blob): Promise<Picture> {
  try {
    const jpeg = await toJpeg(image);
    return { before: image.size, jpeg, url: URL.createObjectURL(jpeg) };
  } catch {
    return { before: image.size };
  }
}

const size = (bytes: number) =>
  bytes >= 1e6 ? `${(bytes / 1e6).toLocaleString("vi", { maximumFractionDigits: 1 })} MB` : `${Math.ceil(bytes / 1e3)} KB`;

type Loaded = { name: string; sheet: Sheet; pictures: Map<string, Picture> };

export function FromSheet({
  bank,
  onDone,
  onStart,
}: {
  bank: Bank;
  onDone: (text: string) => void;
  onStart: () => void;
}) {
  const [loaded, setLoaded] = useState<Loaded>();
  const [reading, setReading] = useState("");
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const blocks = useMemo(() => (loaded ? sheetBlocks(loaded.sheet, loaded.pictures) : []), [loaded]);

  const edited = loaded?.sheet.items.some((item) => item.edited);
  useEffect(() => {
    if (!edited) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [edited]);

  async function open(file: File | undefined) {
    if (!file || reading) return;
    onStart();
    setError("");
    setReading("Đang đọc file…");
    try {
      // Chỉ tải các thư viện đọc file khi cần tới.
      const { openFile } = await import("@/lib/import/file");
      const { rows, images, notes } = await openFile(file);
      const sheet = parseSheet(rows);
      const pictures = new Map<string, Picture>();
      for (const [key, image] of images) {
        setReading(`Đang thu nhỏ ảnh ${pictures.size + 1}/${images.size}…`);
        pictures.set(key, await shrink(image));
      }
      setLoaded({ name: file.name, sheet: { ...sheet, notes: [...notes, ...sheet.notes] }, pictures });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không đọc được file này.");
    }
    setReading("");
  }
  function close() {
    loaded?.pictures.forEach(({ url }) => url && URL.revokeObjectURL(url));
    setLoaded(undefined);
  }
  const drop = {
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      open(e.dataTransfer.files[0]);
    },
  };

  if (loaded) {
    const { name, sheet, pictures } = loaded;
    const all = [...pictures.values()];
    const sum = (pick: (p: Picture) => number) => size(all.reduce((total, p) => total + pick(p), 0));
    return (
      <>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-bold wrap-anywhere">{name}</h2>
            <p className="text-muted-foreground">
              {all.length
                ? `${all.length} ảnh, ${sum((p) => p.before)}. Đổi sang JPEG thành ${sum((p) => p.jpeg?.size ?? 0)}`
                : "Không có ảnh"}
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() => (!edited || confirm("Các câu vừa sửa trên trang sẽ mất. Chọn file khác?")) && close()}
          >
            Chọn file khác
          </Button>
        </div>
        {sheet.notes.map((note) => (
          <Note key={note} tone="warn">
            {note}
          </Note>
        ))}
        <Review
          bank={bank}
          blocks={blocks}
          pictures={pictures}
          onEdit={(row, text) =>
            setLoaded({
              ...loaded,
              sheet: {
                ...sheet,
                items: sheet.items.map((item) =>
                  item.row !== row || item.text === text
                    ? item
                    : // Nội dung mới được đọc lại từ đầu, chỉ lỗi nối nhóm còn đúng.
                      { ...item, text, edited: true, errors: item.errors.filter((e) => e.column === "nhom") },
                ),
              },
            })
          }
          onImported={(cards, text) => {
            const gone = new Set(cards.map((card) => card.item!.row));
            for (const { item, cards } of blocks)
              if (item && cards.every((card) => gone.has(card.item!.row))) gone.add(item.row);
            const items = sheet.items.filter((item) => !gone.has(item.row));
            if (items.length) setLoaded({ ...loaded, sheet: { ...sheet, items } });
            else close();
            onDone(items.length ? `${text} Các câu còn lại ở bên dưới.` : text);
          }}
        />
      </>
    );
  }

  return (
    <div className="grid items-start gap-5 min-[1000px]:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <section
        aria-label="Chọn file"
        {...drop}
        className={cn(
          "rounded-[18px] border-2 border-dashed border-input bg-card px-5 py-11 text-center",
          over && "border-ring bg-accent",
        )}
      >
        <h2 className="text-xl font-bold">Kéo file vào đây</h2>
        <p className="mt-1 mb-4 text-muted-foreground">Nhận .zip, .xlsx, .csv. Tối đa 50 MB, 500 câu, 300 ảnh.</p>
        <label
          className={cn(
            buttonVariants(),
            "cursor-pointer has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
            reading && "pointer-events-none opacity-50",
          )}
        >
          Chọn file
          <input
            type="file"
            accept=".zip,.xlsx,.csv"
            disabled={!!reading}
            className="sr-only"
            onChange={(e) => {
              open(e.target.files?.[0]);
              e.target.value = ""; // chọn lại đúng file đó sau khi sửa
            }}
          />
        </label>
        <p role="status" className="mt-3 text-muted-foreground empty:hidden">
          {reading}
        </p>
        {error && (
          <p role="alert" className="mt-4 rounded-[14px] bg-destructive-muted px-4 py-3 font-medium text-destructive">
            {error}
          </p>
        )}
      </section>
      <section className="rounded-[18px] border bg-card p-5">
        <h2 className="text-xl font-bold">File mẫu</h2>
        <p className="mt-1 mb-3">Điền theo mẫu, mỗi dòng một câu. Sheet “Hướng dẫn” giải thích từng cột.</p>
        <div className="flex flex-wrap gap-2.5">
          {TEMPLATES.map(([file, label]) => (
            <a key={file} href={`/templates/${file}`} download className={cn(buttonVariants({ variant: "outline" }))}>
              {label}
            </a>
          ))}
        </div>
        <h2 className="mt-5 text-lg font-bold">Khi câu hỏi có ảnh</h2>
        <p className="mt-1">
          Nén bảng tính và thư mục <b>assets</b> thành một file zip:
        </p>
        <pre className="my-2.5 overflow-x-auto rounded-xl border bg-background p-3 text-sm/6">
          {"de-cua-toi.zip\n├── cau-hoi.xlsx\n└── assets/\n    ├── tam-giac.png\n    └── do-thi.jpg"}
        </pre>
        <p>
          Trong cột <b>Hình ảnh</b>, ghi <code>assets/tam-giac.png</code>. Ảnh được tự thu nhỏ và đổi sang JPEG.
        </p>
      </section>
    </div>
  );
}
