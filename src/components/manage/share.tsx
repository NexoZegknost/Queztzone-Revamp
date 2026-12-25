import { useState } from "react";
import { renderSVG } from "uqr";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { examUrl } from "@/lib/manage";

export function CopyButton({ text, children }: { text: string; children: string }) {
  const [result, setResult] = useState("");
  return (
    <Button
      variant="secondary"
      onClick={() => {
        // clipboard không có khi mở trang bằng http qua địa chỉ mạng nội bộ.
        (navigator.clipboard?.writeText(text) ?? Promise.reject()).then(
          () => setResult("Đã sao chép"),
          () => setResult("Chưa sao chép được"),
        );
        setTimeout(() => setResult(""), 2000);
      }}
    >
      <span aria-live="polite">{result || children}</span>
    </Button>
  );
}

/** Mã bài hoặc mã lớp, liên kết và mã QR để chiếu trong lớp. */
export function Share({ title, code, url = examUrl(code) }: { title: string; code: string; url?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <CopyButton text={url}>Sao chép liên kết</CopyButton>
      <Dialog>
        <DialogTrigger render={<Button variant="secondary" />}>Mã QR</DialogTrigger>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto text-center text-base sm:max-w-160">
          <DialogTitle className="px-10 text-xl font-bold wrap-anywhere">{title}</DialogTitle>
          {/* Luôn là nét đen trên nền trắng, kể cả ở giao diện tối. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- ảnh vẽ tại chỗ */}
          <img
            src={`data:image/svg+xml,${encodeURIComponent(renderSVG(url, { border: 4 }))}`}
            alt={`Mã QR mở ${url}`}
            className="mx-auto aspect-square w-full max-w-[min(32rem,60dvh)] rounded-xl"
          />
          <p className="text-2xl font-bold tracking-wide">{code}</p>
          <p className="wrap-anywhere text-muted-foreground">{url}</p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
