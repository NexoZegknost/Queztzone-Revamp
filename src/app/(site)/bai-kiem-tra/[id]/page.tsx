import type { Metadata } from "next";
import { Suspense } from "react";
import { ExamPage } from "@/components/manage/exam-page";

export const metadata: Metadata = { title: "Quản lý bài kiểm tra" };

export default function Page({ params, searchParams }: PageProps<"/bai-kiem-tra/[id]">) {
  return (
    <Suspense>
      <ExamPage params={params} searchParams={searchParams} />
    </Suspense>
  );
}
