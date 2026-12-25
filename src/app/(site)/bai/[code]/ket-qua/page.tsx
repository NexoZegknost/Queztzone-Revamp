import type { Metadata } from "next";
import { Suspense } from "react";
import { ResultView } from "@/components/exam/result";

export const metadata: Metadata = { title: "Kết quả" };

export default function ResultPage({ params }: PageProps<"/bai/[code]/ket-qua">) {
  return (
    <Suspense fallback={<p className="loading text-muted-foreground">Đang tải kết quả…</p>}>
      <ResultView params={params} />
    </Suspense>
  );
}
