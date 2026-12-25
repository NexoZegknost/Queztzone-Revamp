import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RegisterForm } from "@/components/password-forms";
import { buttonVariants } from "@/components/ui/button";
import { googleUrl, safeNext } from "@/lib/sign-in";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Đăng ký" };

export default function RegisterPage({ searchParams }: PageProps<"/register">) {
  return (
    <div className="mx-auto mt-6 max-w-110 rounded-[18px] border bg-card p-5.5 text-center">
      <h1 className="text-[28px] font-bold">Đăng ký Queztzone</h1>
      <p className="mt-1 mb-5 text-muted-foreground">Bước sau bạn khai họ tên, vai trò và email.</p>
      <Suspense>
        <Choices searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Choices({ searchParams }: Pick<PageProps<"/register">, "searchParams">) {
  const next = safeNext((await searchParams).next);
  return (
    <>
      <RegisterForm next={next} />
      <hr className="my-5" />
      <a href={googleUrl(next)} className={cn(buttonVariants({ variant: "outline" }), "w-full")}>
        Đăng ký với Google
      </a>
      <p className="mt-4 text-muted-foreground">
        Đã có tài khoản?{" "}
        <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-semibold text-ring underline underline-offset-4">
          Đăng nhập
        </Link>
      </p>
    </>
  );
}
