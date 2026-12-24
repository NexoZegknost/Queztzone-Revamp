import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { googleUrl, safeNext } from "@/lib/sign-in";

export const metadata: Metadata = { title: "Đăng nhập" };

const messages: Record<string, string> = {
  cancelled: "Bạn đã hủy đăng nhập.",
  not_configured: "Trang chưa được cài đặt đăng nhập Google. Bạn vẫn làm bài được mà không cần tài khoản.",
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
      <a href={googleUrl(next)} className={buttonVariants({ className: "w-full" })}>
        Đăng nhập với Google
      </a>
      <Link href={next} className={buttonVariants({ variant: "ghost", className: "mt-2 w-full" })}>
        Làm bài không cần tài khoản
      </Link>
    </>
  );
}
