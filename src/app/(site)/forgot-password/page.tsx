import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/password-forms";

export const metadata: Metadata = { title: "Quên mật khẩu", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <div className="mx-auto mt-6 max-w-110 rounded-[18px] border bg-card p-5.5 text-center">
      <h1 className="text-[28px] font-bold">Quên mật khẩu</h1>
      <p className="mt-1 mb-5 text-muted-foreground">Nhập email để nhận liên kết đặt mật khẩu mới.</p>
      <ForgotPasswordForm />
    </div>
  );
}
