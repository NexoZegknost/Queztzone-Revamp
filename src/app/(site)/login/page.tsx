import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "@/components/password-forms";
import { buttonVariants } from "@/components/ui/button";
import { googleUrl, safeNext } from "@/lib/sign-in";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Đăng nhập" };

const messages: Record<string, string> = {
  cancelled: "Bạn đã hủy đăng nhập.",
  not_configured: "Trang chưa được cài đặt đăng nhập Google. Hãy dùng tên đăng nhập và mật khẩu.",
  failed: "Chưa đăng nhập được. Hãy thử lại.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <div className="mx-auto mt-6 max-w-110 rounded-[18px] border bg-card p-5.5 text-center">
      <h1 className="text-[28px] font-bold">Đăng nhập Queztzone</h1>
      <p className="mt-1 mb-5 text-muted-foreground">
        Dùng tài khoản để làm tiếp bài trên mọi thiết bị, hoặc để soạn và giao bài.
      </p>
      <Suspense>
        <Choices searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Choices({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { next: wanted, error } = await searchParams;
  const next = safeNext(wanted);
  return (
    <>
      {error && (
        <p role="alert" className="mb-4 font-medium text-destructive">
          {messages[String(error)] ?? messages.failed}
        </p>
      )}
      <LoginForm next={next} />
      <p className="mt-4 flex flex-wrap justify-between gap-x-4 gap-y-2">
        <Link href={`/register?next=${encodeURIComponent(next)}`} className="font-semibold text-ring underline underline-offset-4">
          Đăng ký tài khoản
        </Link>
        <Link href="/forgot-password" className="font-semibold text-ring underline underline-offset-4">
          Quên mật khẩu?
        </Link>
      </p>
      <hr className="my-5" />
      <a href={googleUrl(next)} className={cn(buttonVariants({ variant: "outline" }), "w-full")}>
        Đăng nhập với Google
      </a>
      <Link href={next} className={buttonVariants({ variant: "ghost", className: "mt-2 w-full" })}>
        Làm bài không cần tài khoản
      </Link>
    </>
  );
}
