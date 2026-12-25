import type { Metadata } from "next";
import { Suspense } from "react";
import { Intro } from "@/components/exam/intro";

export const metadata: Metadata = { title: "Vào bài kiểm tra" };

export default function ExamPage({ params, searchParams }: PageProps<"/bai/[code]">) {
  return (
    <Suspense fallback={<p className="loading text-muted-foreground">Đang tải bài…</p>}>
      <Intro params={params} searchParams={searchParams} />
    </Suspense>
  );
}
