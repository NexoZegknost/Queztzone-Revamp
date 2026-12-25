"use client";

import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Notice } from "@/components/notice";
import { Button, buttonVariants } from "@/components/ui/button";
import { useApi } from "@/hooks/use-api";
import type { Bank } from "@/lib/bank";
import { cn } from "@/lib/utils";
import { LoadError } from "../load-error";
import { FromSheet } from "./from-sheet";
import { FromText } from "./from-text";

const TABS = [
  ["sheet", "Từ bảng tính"],
  ["text", "Soạn bằng văn bản"],
] as const;

export function ImportPage() {
  const { data, error, reload } = useApi<{ banks: Bank[] }>("/banks");
  const wanted = useSearchParams().get("bank");
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <p className="loading text-muted-foreground">Đang tải ngân hàng câu hỏi…</p>;
  const bank = data.banks.find((b) => b.id === wanted) ?? (wanted ? undefined : data.banks[0]);
  if (!bank)
    return (
      <Notice
        title="Chưa có ngân hàng để nhập câu hỏi"
        actions={
          <Link href="/ngan-hang" className={buttonVariants()}>
            Về ngân hàng câu hỏi
          </Link>
        }
      >
        <p>Chọn hoặc tạo một ngân hàng rồi bấm Nhập nhiều câu.</p>
      </Notice>
    );
  return <Importer key={bank.id} bank={bank} />;
}

function Importer({ bank }: { bank: Bank }) {
  const [tab, setTab] = useState<"sheet" | "text">("sheet");
  const [done, setDone] = useState("");
  const finish = (text: string) => {
    setDone(text);
    scrollTo(0, 0);
  };
  const props = { bank, onDone: finish, onStart: () => setDone("") };

  return (
    <>
      <div className="mb-5 flex items-center gap-2">
        <Link
          href={`/ngan-hang?bank=${bank.id}`}
          aria-label="Về ngân hàng câu hỏi"
          className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "-ml-2")}
        >
          <ArrowLeftIcon className="size-6" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-[28px]/tight font-extrabold">Nhập nhiều câu hỏi</h1>
          <p className="truncate text-muted-foreground">Vào ngân hàng {bank.title}</p>
        </div>
      </div>
      <div role="group" aria-label="Cách nhập" className="mb-5 flex flex-wrap gap-2.5">
        {TABS.map(([id, label]) => (
          <Button
            key={id}
            variant="outline"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className="aria-pressed:border-ring aria-pressed:bg-accent aria-pressed:text-ring"
          >
            {label}
          </Button>
        ))}
      </div>
      <div role="status">
        {done && (
          <p className="mb-4 rounded-[14px] bg-success-muted px-4 py-3 font-medium text-success">
            {done}{" "}
            <Link href={`/ngan-hang?bank=${bank.id}`} className="underline underline-offset-4">
              Xem trong ngân hàng
            </Link>
          </p>
        )}
      </div>
      {/* Giữ cả hai phần để đổi qua lại không mất nội dung. */}
      <div hidden={tab !== "sheet"}>
        <FromSheet {...props} />
      </div>
      <div hidden={tab !== "text"}>
        <FromText {...props} />
      </div>
    </>
  );
}
