"use client";

import { FlameIcon } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { useApi } from "@/hooks/use-api";
import type { Me } from "@/lib/api";
import type { Study } from "@/lib/study";

/** Nhắc ôn tập ở trang chủ, chỉ với người đã đăng nhập. */
export function StudyReminder() {
  const { data: me } = useApi<Me>("/me");
  return me ? <Reminder /> : null;
}

function Reminder() {
  const { data } = useApi<Study>("/me/study");
  if (!data || (!data.due && !data.streak)) return null;
  const { due, streak, today, days } = data;
  return (
    <section className="mb-9 flex flex-wrap items-center gap-x-6 gap-y-4 rounded-[18px] border bg-card p-5.5">
      <div className="flex-[1_1_16rem]">
        <h2 className="text-xl font-bold">{due ? `Hôm nay có ${due} câu cần ôn` : "Hôm nay không có câu cần ôn"}</h2>
        {streak > 0 && (
          <p className="mt-1 flex items-center gap-1.5 text-muted-foreground">
            <FlameIcon aria-hidden className="size-5 fill-notice text-notice-border" />
            Chuỗi {streak} ngày{!days.includes(today) && ", học hôm nay để giữ chuỗi"}
          </p>
        )}
      </div>
      <Link href="/on-tap" className={buttonVariants({ variant: due ? "default" : "secondary" })}>
        {due ? "Ôn ngay" : "Xem ôn tập"}
      </Link>
    </section>
  );
}
