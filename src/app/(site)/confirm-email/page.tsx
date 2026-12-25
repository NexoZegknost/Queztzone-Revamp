import type { Metadata } from "next";
import { ConfirmEmail } from "@/components/password-forms";

export const metadata: Metadata = { title: "Xác nhận email", robots: { index: false } };

export default function ConfirmEmailPage() {
  return <ConfirmEmail />;
}
