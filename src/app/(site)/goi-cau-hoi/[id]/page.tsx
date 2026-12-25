import type { Metadata } from "next";
import { Suspense } from "react";
import { PackageEditor } from "@/components/manage/package-editor";

export const metadata: Metadata = { title: "Soạn gói câu hỏi" };

export default function Page({ params }: PageProps<"/goi-cau-hoi/[id]">) {
  return (
    <Suspense>
      <PackageEditor params={params} />
    </Suspense>
  );
}
