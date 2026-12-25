import type { Metadata } from "next";
import { Be_Vietnam_Pro, Tinos } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import "./noel.css";
import "./tet.css";

const beVietnamPro = Be_Vietnam_Pro({
  variable: "--font-be-vietnam-pro",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
});

// Chỉ dùng cho đề giấy nên không tải trước.
const tinos = Tinos({
  variable: "--font-tinos",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "700"],
  style: ["normal", "italic"],
  preload: false,
});

export const metadata: Metadata = {
  title: { default: "Queztzone", template: "%s | Queztzone" },
  description: "Làm bài tập trực tuyến với nhiều dạng câu hỏi.",
};

// Chạy trước khi trang hiện ra để không nháy sai màu.
const themeScript = `(function(){var t,e;try{t=localStorage.getItem("theme");e=localStorage.getItem("effects")}catch(_){}var c=document.documentElement.classList;if(t?t!=="light"&&t!=="tet":matchMedia("(prefers-color-scheme: dark)").matches)c.add("dark");if(t==="noel"||t==="tet")c.add(t);if(e==="off")c.add("still")})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="vi"
      className={`${beVietnamPro.variable} ${tinos.variable} antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
