import type { Metadata } from "next";
import { Suspense } from "react";
import { NewQuestion } from "@/components/bank/editor-page";

export const metadata: Metadata = { title: "Câu hỏi mới" };

export default function NewQuestionPage({ searchParams }: PageProps<"/ngan-hang/cau-moi">) {
  return (
    <Suspense>
      <NewQuestion searchParams={searchParams} />
    </Suspense>
  );
}
