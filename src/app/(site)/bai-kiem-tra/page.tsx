import type { Metadata } from "next";
import { Suspense } from "react";
import { ExamsPage } from "@/components/manage/exams-page";

export const metadata: Metadata = { title: "Bài kiểm tra" };

export default function Page() {
  return (
    <Suspense>
      <ExamsPage />
    </Suspense>
  );
}
