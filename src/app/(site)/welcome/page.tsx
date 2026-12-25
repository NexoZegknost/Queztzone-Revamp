import type { Metadata } from "next";
import { Suspense } from "react";
import { RoleChoice } from "@/components/role-choice";
import { safeNext } from "@/lib/sign-in";

export const metadata: Metadata = { title: "Chọn vai trò" };

export default function WelcomePage({ searchParams }: PageProps<"/welcome">) {
  return (
    <div className="mx-auto max-w-160">
      <h1 className="mb-5 text-[28px] font-bold text-balance">Bạn dùng Queztzone để làm gì?</h1>
      <Suspense>
        <Choice searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Choice({ searchParams }: Pick<PageProps<"/welcome">, "searchParams">) {
  return <RoleChoice next={safeNext((await searchParams).next)} />;
}
