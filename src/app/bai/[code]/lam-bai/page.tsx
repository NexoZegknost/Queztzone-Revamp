import type { Metadata } from "next";
import { Suspense } from "react";
import { AttemptView } from "@/components/exam/attempt";

export const metadata: Metadata = { title: "Làm bài" };

export default function AttemptPage({ params }: PageProps<"/bai/[code]/lam-bai">) {
  return (
    <Suspense>
      <AttemptView params={params} />
    </Suspense>
  );
}
