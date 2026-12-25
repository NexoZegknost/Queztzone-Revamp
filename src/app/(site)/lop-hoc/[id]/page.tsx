import type { Metadata } from "next";
import { Suspense } from "react";
import { OwnClassPage } from "@/components/classes/own-class";

export const metadata: Metadata = { title: "Quản lý lớp" };

export default function Page({ params }: PageProps<"/lop-hoc/[id]">) {
  return (
    <Suspense>
      <OwnClassPage params={params} />
    </Suspense>
  );
}
