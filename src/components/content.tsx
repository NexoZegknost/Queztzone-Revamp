import "katex/contrib/mhchem";
import Markdown, { defaultUrlTransform, type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { cn } from "@/lib/utils";
import { keepPunctuation } from "@/lib/keep-punctuation";
import { ZoomImage } from "@/components/zoom-image";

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
  table,
  a,
  // Hình có nút phóng to, mà nút không được nằm trong thẻ p.
  p: ({ children }) => <div>{children}</div>,
  img: ({ src, alt }) => <ZoomImage src={String(src)} alt={alt ?? ""} />,
};
// Đáp án nằm trong label, nên chỉ dùng thẻ trong dòng và không có nút bên trong.
const inline: Components = {
  a: ({ children }) => <>{children}</>,
  p: ({ children }) => <span>{children}</span>,
  // eslint-disable-next-line @next/next/no-img-element -- ảnh đã thu nhỏ sẵn và có thể nằm ở kho khác
  img: ({ src, alt }) => <img src={src} alt={alt} className="inline-block max-h-60 rounded-lg bg-white" />,
};

/** Hiển thị Markdown, LaTeX, bảng và ảnh. Dùng cho đề, đáp án, lời giải và phần soạn của giáo viên. */
export function Content({
  text,
  inline: isInline = false,
  className,
}: {
  text: string;
  inline?: boolean;
  className?: string;
}) {
  const Tag = isInline ? "span" : "div";
  return (
    <Tag className={cn("content", className)}>
      <Markdown
        remarkPlugins={[[remarkGfm, { singleTilde: false }], remarkMath]}
        rehypePlugins={[
          [rehypeKatex, { errorColor: "var(--destructive)" }],
          keepPunctuation,
        ]}
        // Ảnh chưa tải lên ở trang nhập câu hỏi.
        urlTransform={(url, key) => (key === "src" && url.startsWith("blob:") ? url : defaultUrlTransform(url))}
        components={isInline ? inline : block}
      >
        {text}
      </Markdown>
    </Tag>
  );
}
