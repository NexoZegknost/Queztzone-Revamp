import type { Metadata } from "next";
import { Suspense } from "react";
import { BankPage } from "@/components/bank/bank-page";

export const metadata: Metadata = { title: "Ngân hàng câu hỏi" };

export default function QuestionBankPage() {
  return (
    <Suspense>
      <BankPage />
    </Suspense>
  );
}
