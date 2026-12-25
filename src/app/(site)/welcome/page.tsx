import type { Metadata } from "next";
import { Suspense } from "react";
import { Welcome } from "@/components/profile-form";
import { safeNext } from "@/lib/sign-in";

export const metadata: Metadata = { title: "Thông tin của bạn" };

export default function WelcomePage({ searchParams }: PageProps<"/welcome">) {
  return (
    <div className="mx-auto max-w-160">
      <h1 className="mb-5 text-[28px] font-bold">Thông tin của bạn</h1>
      <Suspense>
        <Form searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Form({ searchParams }: Pick<PageProps<"/welcome">, "searchParams">) {
  return <Welcome next={safeNext((await searchParams).next)} />;
}
