import type { Metadata } from "next";
import { Progress } from "@/components/exam/progress";

export const metadata: Metadata = { title: "Tiến bộ" };

export default function Page() {
  return <Progress />;
}
