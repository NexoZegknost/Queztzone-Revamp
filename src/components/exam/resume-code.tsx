"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function ResumeCode({ code, onClose }: { code: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 border-b bg-card px-5 py-4">
      <div className="flex-[1_1_16rem]">
        <p>
          Mã làm tiếp của bạn: <b className="text-[19px] tracking-wider whitespace-nowrap">{code}</b>
        </p>
        <p className="text-sm text-muted-foreground">
          Ghi lại mã này. Bạn cần mã để làm tiếp nếu phải đổi máy hoặc đổi trình duyệt.
        </p>
      </div>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          onClick={() =>
            navigator.clipboard?.writeText(code).then(
              () => setCopied(true),
              () => {},
            )
          }
        >
          {copied ? "Đã chép" : "Chép mã"}
        </Button>
        <Button onClick={onClose}>Đã ghi lại</Button>
      </div>
    </div>
  );
}
