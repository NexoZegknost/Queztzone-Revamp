import type { Metadata } from "next";
import { Suspense } from "react";
import { ImportPage } from "@/components/bank/import/import-page";

export const metadata: Metadata = { title: "Nhập nhiều câu hỏi" };

export default function ImportQuestionsPage() {
  return (
    <Suspense>
      <ImportPage />
    </Suspense>
  );
}
