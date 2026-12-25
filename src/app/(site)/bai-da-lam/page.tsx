import type { Metadata } from "next";
import { PastAttempts } from "@/components/exam/past-attempts";

export const metadata: Metadata = { title: "Bài đã làm" };

export default function Page() {
  return <PastAttempts />;
}
