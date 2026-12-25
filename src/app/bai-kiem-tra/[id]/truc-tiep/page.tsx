import type { Metadata } from "next";
import { Suspense } from "react";
import { Host } from "@/components/live/host";

export const metadata: Metadata = { title: "Phòng thi" };

export default function RoomPage({ params }: PageProps<"/bai-kiem-tra/[id]/truc-tiep">) {
  return (
    <Suspense>
      <Host params={params} />
    </Suspense>
  );
}
