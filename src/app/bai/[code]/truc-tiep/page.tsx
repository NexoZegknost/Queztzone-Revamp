import type { Metadata } from "next";
import { Suspense } from "react";
import { Player } from "@/components/live/player";

export const metadata: Metadata = { title: "Thi trực tiếp" };

export default function LivePage({ params }: PageProps<"/bai/[code]/truc-tiep">) {
  return (
    <Suspense>
      <Player params={params} />
    </Suspense>
  );
}
