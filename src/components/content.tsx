import "katex/contrib/mhchem";
import { createContext, useContext, type ReactNode } from "react";
import Markdown, { defaultUrlTransform, type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { cn } from "@/lib/utils";
import { blankSlots } from "@/lib/blank-slots";
import { keepPunctuation } from "@/lib/keep-punctuation";
import { AudioPlayer } from "@/components/audio-player";
import { ZoomImage } from "@/components/zoom-image";

const BlankContext = createContext<(id: string) => ReactNode>(() => null);
function BlankSlot({ id }: { id: string }) {
  return useContext(BlankContext)(id);
}
const slot = { "blank-slot": BlankSlot } as Components;
/** Chỗ trống khi chỉ để đọc. */
export const readBlank = (id: string) => (
  <span className="rounded-md border border-dashed border-input px-2 whitespace-nowrap text-muted-foreground">({id}) …</span>
);

// File nghe viết như ảnh: ![tên](/audio/….mp3)
const isAudio = (src: unknown): src is string => typeof src === "string" && src.startsWith("/audio/");

const table: Components["table"] = ({ children }) => (
  <div
    tabIndex={0}
    role="group"
    aria-label="Bảng"
    className="overflow-x-auto rounded-[14px] border"
  >
    <table>{children}</table>
  </div>
);
const a: Components["a"] = ({ href, children }) => (
  <a href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
);
const block: Components = {
  ...slot,
  table,
  a,
  // Hình có nút phóng to, mà nút không được nằm trong thẻ p.
  p: ({ children }) => <div>{children}</div>,
  img: ({ src, alt }) =>
    isAudio(src) ? <AudioPlayer src={src} name={alt ?? ""} /> : <ZoomImage src={String(src)} alt={alt ?? ""} />,
};
// Đáp án nằm trong label, nên chỉ dùng thẻ trong dòng và không có nút bên trong.
const inline: Components = {
  ...slot,
  a: ({ children }) => <>{children}</>,
  p: ({ children }) => <span>{children}</span>,
  img: ({ src, alt }) =>
    isAudio(src) ? (
      <AudioPlayer src={src} name={alt ?? ""} />
    ) : (
      // eslint-disable-next-line @next/next/no-img-element -- ảnh đã thu nhỏ sẵn và có thể nằm ở kho khác
      <img src={src} alt={alt} className="inline-block max-h-60 rounded-lg bg-white" />
    ),
};

/** Hiển thị Markdown, LaTeX, bảng và ảnh. Dùng cho đề, đáp án, lời giải và phần soạn của giáo viên. */
export function Content({
  text,
  inline: isInline = false,
  blank,
  className,
}: {
  text: string;
  inline?: boolean;
  /** Vẽ các chỗ trống [[1]] ở câu điền chỗ trống. Không có thì [[1]] là chữ thường. */
  blank?: (id: string) => ReactNode;
  className?: string;
}) {
  const Tag = isInline ? "span" : "div";
  const content = (
    <Tag className={cn("content", className)}>
      <Markdown
        remarkPlugins={[[remarkGfm, { singleTilde: false }], remarkMath]}
        rehypePlugins={[
          [rehypeKatex, { errorColor: "var(--destructive)" }],
          keepPunctuation,
          ...(blank ? [blankSlots] : []),
        ]}
        // Ảnh chưa tải lên ở trang nhập câu hỏi.
        urlTransform={(url, key) => (key === "src" && url.startsWith("blob:") ? url : defaultUrlTransform(url))}
        components={isInline ? inline : block}
      >
        {text}
      </Markdown>
    </Tag>
  );
  return blank ? <BlankContext value={blank}>{content}</BlankContext> : content;
}
