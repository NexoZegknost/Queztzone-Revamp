import type { Metadata } from "next";
import { Suspense } from "react";
import { PrintPage } from "@/components/manage/print-page";

export const metadata: Metadata = { title: "In đề" };

export default function Page({ params }: PageProps<"/bai-kiem-tra/[id]/in/[print]">) {
  return (
    <Suspense>
      <PrintPage params={params} />
    </Suspense>
  );
}
