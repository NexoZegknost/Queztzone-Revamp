import type { Metadata } from "next";
import { Review } from "@/components/study/review";

export const metadata: Metadata = { title: "Ôn tập" };

export default function Page() {
  return <Review />;
}
