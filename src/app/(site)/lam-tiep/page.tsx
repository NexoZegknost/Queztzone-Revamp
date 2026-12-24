import type { Metadata } from "next";
import { CodeForm } from "@/components/code-form";

export const metadata: Metadata = { title: "Làm tiếp bằng mã" };

export default function ResumePage() {
  return (
    <div className="mx-auto max-w-160">
      <h1 className="mb-5 text-[28px] font-bold">Làm tiếp bằng mã</h1>
      <div className="rounded-[18px] border bg-card p-4.5 sm:p-5.5">
        <CodeForm
          label="Mã làm tiếp"
          hint="Mã gồm 8 ký tự, hiện trong bài khi bạn bắt đầu làm. Bài đã nộp thì không mở lại được bằng mã này."
        />
      </div>
    </div>
  );
}
