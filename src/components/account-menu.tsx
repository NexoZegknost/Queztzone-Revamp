"use client";

import Link from "next/link";
import { redirect, usePathname } from "next/navigation";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useApi } from "@/hooks/use-api";
import { errorCode, type Me, signOut } from "@/lib/api";

const accountPages = ["/login", "/register", "/forgot-password", "/reset-password", "/confirm-email", "/welcome"];

/** Nút "Đăng nhập" của khách, hoặc menu của người đã đăng nhập. */
export function AccountMenu() {
  const { data: me, error } = useApi<Me>("/me");
  const [failed, setFailed] = useState(false);
  const pathname = usePathname();
  const next = encodeURIComponent(accountPages.includes(pathname) ? "/" : pathname);

  if (!me)
    return error && errorCode(error) === "not_signed_in" ? (
      <Link href={`/login?next=${next}`} className={buttonVariants({ variant: "secondary" })}>
        Đăng nhập
      </Link>
    ) : null;

  // Đóng trang khai thông tin giữa chừng thì lần sau khai tiếp.
  if (!me.onboarded && pathname !== "/welcome") redirect(`/welcome?next=${next}`);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="icon" aria-label={`Tài khoản của ${me.name}`} />}>
        {/* Tên người Việt gọi bằng chữ cuối. */}
        {me.name.trim().split(/\s+/).at(-1)![0].toUpperCase()}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 p-2">
        <div className="px-2.5 py-2 text-sm wrap-anywhere">
          <p className="text-base font-semibold">{me.name}</p>
          <p className="text-muted-foreground">{me.email ?? me.username}</p>
          <p className="text-muted-foreground">
            {me.role === "lecturer" ? "Lecturer" : "Learner"}
            {me.lecturerRequest === "pending" && ", đang chờ duyệt Lecturer"}
          </p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/bai-da-lam" />} className="min-h-11 px-2.5 text-base">
          Bài đã làm
        </DropdownMenuItem>
        {me.role === "learner" && !me.lecturerRequest && (
          <DropdownMenuItem render={<Link href={`/welcome?next=${next}`} />} className="min-h-11 px-2.5 text-base">
            Trở thành Lecturer
          </DropdownMenuItem>
        )}
        <DropdownMenuItem render={<Link href="/settings" />} className="min-h-11 px-2.5 text-base">
          Thông tin cá nhân
        </DropdownMenuItem>
        <DropdownMenuItem
          className="min-h-11 px-2.5 text-base"
          closeOnClick={false}
          onClick={() => signOut().catch(() => setFailed(true))}
        >
          Đăng xuất
        </DropdownMenuItem>
        {failed && (
          <p role="alert" className="px-2.5 py-1 text-sm font-medium text-destructive">
            Chưa đăng xuất được. Thử lại.
          </p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
