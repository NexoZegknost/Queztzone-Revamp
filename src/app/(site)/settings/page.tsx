import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountSettings } from "@/components/account-settings";

export const metadata: Metadata = { title: "Tài khoản" };

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-160">
      <h1 className="mb-5 text-[28px] font-bold">Tài khoản</h1>
      <Suspense>
        <AccountSettings />
      </Suspense>
    </div>
  );
}
