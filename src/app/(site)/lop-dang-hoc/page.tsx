import type { Metadata } from "next";
import { Suspense } from "react";
import { JoinedClasses } from "@/components/classes/joined-classes";

export const metadata: Metadata = { title: "Lớp đang học" };

export default function Page() {
  return (
    <Suspense>
      <JoinedClasses />
    </Suspense>
  );
}
