import type { Metadata } from "next";
import { Suspense } from "react";
import { PackagesPage } from "@/components/manage/packages-page";

export const metadata: Metadata = { title: "Gói câu hỏi" };

export default function Page() {
  return (
    <Suspense>
      <PackagesPage />
    </Suspense>
  );
}
