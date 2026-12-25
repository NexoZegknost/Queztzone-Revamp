import type { Metadata } from "next";
import { Suspense } from "react";
import { PastResult } from "@/components/exam/result";

export const metadata: Metadata = { title: "Chi tiết bài làm" };

export default function Page({ params }: PageProps<"/bai-da-lam/[id]">) {
  return (
    <Suspense fallback={<p className="loading text-muted-foreground">Đang tải kết quả…</p>}>
      <PastResult params={params} />
    </Suspense>
  );
}
