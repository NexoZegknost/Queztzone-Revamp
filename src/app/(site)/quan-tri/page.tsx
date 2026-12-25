import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminPage } from "@/components/admin/admin-page";

export const metadata: Metadata = { title: "Quản trị" };

export default function Page({ searchParams }: PageProps<"/quan-tri">) {
  return (
    <Suspense>
      <AdminPage searchParams={searchParams} />
    </Suspense>
  );
}
