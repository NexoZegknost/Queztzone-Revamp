import { SearchIcon } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { AccountMenu } from "@/components/account-menu";
import { HideWhenTeaching, MobileNav, SiteNav } from "@/components/site-nav";
import { SettingsMenu } from "@/components/settings-menu";
import { Input } from "@/components/ui/input";

export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 sm:px-5">
        <Suspense>
          <MobileNav />
        </Suspense>
        <Link
          href="/"
          className="logo flex min-h-11 items-center gap-2.5 rounded-lg text-[19px] font-extrabold outline-ring focus-visible:outline-2"
        >
          <svg aria-hidden width="30" height="30" viewBox="0 0 30 30">
            <rect width="30" height="30" rx="9" fill="var(--primary)" />
            <path
              d="M8 15.5l5 5 9.5-11"
              fill="none"
              stroke="var(--primary-foreground)"
              strokeWidth="3.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="max-[430px]:sr-only">Queztzone</span>
        </Link>
        <Suspense>
          <HideWhenTeaching>
            <Form action="/" role="search" className="relative order-last mx-auto basis-full sm:order-none sm:max-w-150 sm:flex-1">
              <SearchIcon
                aria-hidden
                className="pointer-events-none absolute top-3 left-3.5 size-5 text-muted-foreground"
              />
              <Input
                type="search"
                name="q"
                aria-label="Tìm đề công khai"
                placeholder="Tìm đề công khai"
                className="h-11 pl-11"
              />
            </Form>
          </HideWhenTeaching>
        </Suspense>
        <div className="ml-auto flex items-center gap-2 sm:ml-0">
          <SettingsMenu />
          <Suspense>
            <AccountMenu />
          </Suspense>
        </div>
      </header>
      <div className="flex items-start">
        <aside className="hidden w-58 flex-none px-2.5 py-3 min-[900px]:block">
          <Suspense>
            <SiteNav />
          </Suspense>
        </aside>
        <main className="mx-auto w-full min-w-0 max-w-250 px-4 pt-3 pb-14 sm:px-5">{children}</main>
      </div>
    </>
  );
}
