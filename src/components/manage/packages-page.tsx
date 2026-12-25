"use client";

import Link from "next/link";
import { LoadError } from "@/components/bank/load-error";
import { buttonVariants } from "@/components/ui/button";
import { useApi } from "@/hooks/use-api";
import type { Bank } from "@/lib/bank";
import type { Package } from "@/lib/manage";
import { card, textLink } from "./fields";

export function PackagesPage() {
  const packages = useApi<{ packages: Package[] }>("/packages");
  const banks = useApi<{ banks: Bank[] }>("/banks");
  const error = packages.error ?? banks.error;
  if (error)
    return (
      <LoadError
        error={error}
        reload={() => {
          packages.reload();
          banks.reload();
        }}
      />
    );
  if (!packages.data || !banks.data) return <p className="loading text-muted-foreground">Đang tải gói câu hỏi…</p>;
  const list = packages.data.packages;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px]/tight font-extrabold">Gói câu hỏi</h1>
        {banks.data.banks.length > 0 && (
          <Link href="/goi-cau-hoi/moi" className={buttonVariants()}>
            Tạo gói
          </Link>
        )}
      </div>
      {!banks.data.banks.length ? (
        <section className={card}>
          <h2 className="text-xl font-bold">Cần có ngân hàng câu hỏi trước</h2>
          <p className="mt-1 mb-4 text-muted-foreground">Gói bốc câu từ một ngân hàng, nên hãy tạo ngân hàng và thêm câu hỏi.</p>
          <Link href="/ngan-hang" className={buttonVariants()}>
            Mở ngân hàng câu hỏi
          </Link>
        </section>
      ) : (
        !list.length && (
          <p className="text-muted-foreground">
            Chưa có gói nào. Gói cho biết mỗi đề lấy bao nhiêu câu, ở chương và mức độ nào.
          </p>
        )
      )}
      <ul className="grid gap-4 sm:grid-cols-2">
        {list.map((p) => (
          <li key={p.id} className={card}>
            <h2 className="text-lg font-bold wrap-anywhere">
              <Link href={`/goi-cau-hoi/${p.id}`} className="outline-ring hover:underline focus-visible:outline-2">
                {p.title}
              </Link>
            </h2>
            <p className="text-muted-foreground">
              {banks.data!.banks.find((b) => b.id === p.bankId)?.title}. Mỗi đề {p.questionCount} câu.
              {p.splitAttempts !== null && ` Đủ cho ${p.splitAttempts} lần làm không trùng câu.`}
            </p>
            <p className="text-sm text-muted-foreground">
              {p.examCount ? `Dùng trong ${p.examCount} bài kiểm tra.` : "Chưa dùng trong bài kiểm tra nào."}
            </p>
            {p.problem ? (
              <p className="mt-2 font-medium text-destructive">{p.problem}</p>
            ) : (
              <Link href={`/bai-kiem-tra/moi?package=${p.id}`} className={`mt-2 inline-flex min-h-11 items-center ${textLink}`}>
                Tạo bài kiểm tra từ gói này
              </Link>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
