import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/password-forms";

export const metadata: Metadata = { title: "Đặt mật khẩu mới", robots: { index: false } };

export default function ResetPasswordPage() {
  return (
    <div className="mx-auto mt-6 max-w-110 rounded-[18px] border bg-card p-5.5 text-center">
      <h1 className="text-[28px] font-bold">Đặt mật khẩu mới</h1>
      <p className="mt-1 mb-5 text-muted-foreground">Mọi thiết bị đang đăng nhập tài khoản này sẽ bị đăng xuất.</p>
      <ResetPasswordForm />
    </div>
  );
}
