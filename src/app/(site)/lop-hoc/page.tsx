import type { Metadata } from "next";
import { Suspense } from "react";
import { OwnClasses } from "@/components/classes/own-classes";

export const metadata: Metadata = { title: "Lớp học" };

export default function Page() {
  return (
    <Suspense>
      <OwnClasses />
    </Suspense>
  );
}
