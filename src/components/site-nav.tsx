"use client";

import {
  ChartLineIcon,
  ClipboardListIcon,
  DatabaseIcon,
  GraduationCapIcon,
  HistoryIcon,
  HouseIcon,
  LogInIcon,
  MenuIcon,
  PackageIcon,
  RepeatIcon,
  ShieldCheckIcon,
  UsersIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useApi } from "@/hooks/use-api";
import type { Me } from "@/lib/api";

const home = { href: "/", label: "Trang chủ", icon: HouseIcon };
const past = { href: "/bai-da-lam", label: "Bài đã làm", icon: HistoryIcon };
const progress = { href: "/tien-bo", label: "Tiến bộ", icon: ChartLineIcon };
const review = { href: "/on-tap", label: "Ôn tập", icon: RepeatIcon };
const classes = { href: "/lop-dang-hoc", label: "Lớp đang học", icon: GraduationCapIcon };
const resume = { href: "/lam-tiep", label: "Làm tiếp bằng mã", icon: LogInIcon };
const teaching = [
  { href: "/ngan-hang", label: "Ngân hàng câu hỏi", icon: DatabaseIcon },
  { href: "/goi-cau-hoi", label: "Gói câu hỏi", icon: PackageIcon },
  { href: "/bai-kiem-tra", label: "Bài kiểm tra", icon: ClipboardListIcon },
  { href: "/lop-hoc", label: "Lớp học", icon: UsersIcon },
];
const admin = { href: "/quan-tri", label: "Quản trị", icon: ShieldCheckIcon };

export function SiteNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { data: me, error } = useApi<Me>("/me");
  const item = ({ href, label, icon: Icon }: typeof home) => (
    <Link
      key={href}
      href={href}
      onClick={onNavigate}
      aria-current={pathname === href ? "page" : undefined}
      className="flex min-h-11 items-center gap-3.5 rounded-lg px-3.5 font-medium outline-ring hover:bg-accent focus-visible:outline-2 aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-semibold aria-[current=page]:text-sidebar-accent-foreground"
    >
      <Icon aria-hidden className="size-5.5" />
      {label}
    </Link>
  );
  return (
    <nav aria-label="Menu chính" className="flex flex-col gap-1">
      {item(home)}
      {me && item(classes)}
      {me && item(past)}
      {me && item(progress)}
      {me && item(review)}
      {!!error && item(resume)}
      {me?.role === "lecturer" && (
        <>
          <p className="mx-1 mt-2.5 border-t px-2.5 pt-4 pb-1.5 text-sm font-semibold text-muted-foreground">Giảng dạy</p>
          {teaching.map(item)}
        </>
      )}
      {me?.admin && item(admin)}
    </nav>
  );
}

/** Các trang giảng dạy và quản trị có ô tìm riêng nên ẩn ô tìm đề. */
export function HideWhenTeaching({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return [...teaching, admin].some(({ href }) => pathname.startsWith(href)) ? <div className="flex-1" /> : children;
}

/** Menu trên màn hình hẹp. */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={<Button variant="ghost" size="icon" className="min-[900px]:hidden" aria-label="Mở menu" />}
      >
        <MenuIcon className="size-6" />
      </SheetTrigger>
      <SheetContent side="left" className="p-4 text-base">
        <SheetTitle className="flex min-h-9 items-center px-3.5">Queztzone</SheetTitle>
        <SiteNav onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
