import type { Metadata } from "next";
import { Suspense } from "react";
import { EditQuestion } from "@/components/bank/editor-page";

export const metadata: Metadata = { title: "Soạn câu hỏi" };

export default function QuestionPage({ params }: PageProps<"/ngan-hang/cau/[number]">) {
  return (
    <Suspense>
      <EditQuestion params={params} />
    </Suspense>
  );
}
