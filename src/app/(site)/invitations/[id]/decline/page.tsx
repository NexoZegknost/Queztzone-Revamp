import type { Metadata } from "next";
import { Suspense } from "react";
import { DeclineInvitation } from "@/components/decline-invitation";

export const metadata: Metadata = { title: "Ngừng nhận thư mời", robots: { index: false } };

export default function DeclinePage({ params }: PageProps<"/invitations/[id]/decline">) {
  return (
    <Suspense>
      <DeclineInvitation params={params} />
    </Suspense>
  );
}
