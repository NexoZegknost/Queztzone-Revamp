import type { Metadata } from "next";
import { Suspense } from "react";
import { JoinClass } from "@/components/classes/join-class";

export const metadata: Metadata = { title: "Vào lớp" };

export default function Page({ params }: PageProps<"/lop/[code]">) {
  return (
    <Suspense>
      <JoinClass params={params} />
    </Suspense>
  );
}
