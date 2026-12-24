"use client";

import { HouseIcon, LogInIcon, MenuIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const links = [
  { href: "/", label: "Trang chủ", icon: HouseIcon },
  { href: "/lam-tiep", label: "Làm tiếp bằng mã", icon: LogInIcon },
] as const;

export function SiteNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Menu chính" className="flex flex-col gap-1">
      {links.map(({ href, label, icon: Icon }) => (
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
      ))}
    </nav>
  );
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
