"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { Notice } from "@/components/notice";
import { Button, buttonVariants } from "@/components/ui/button";
import { useApi } from "@/hooks/use-api";
import { api, errorCode, errorText } from "@/lib/api";
import type { FoundClass } from "@/lib/classes";

export function JoinClass({ params }: Pick<PageProps<"/lop/[code]">, "params">) {
  const { code } = use(params);
  const router = useRouter();
  const { data, error, reload } = useApi<FoundClass>(`/classes/${encodeURIComponent(code)}`);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  if (error)
    return (
      <Notice
        title={errorCode(error) === "class_not_found" ? "Không tìm thấy lớp" : "Chưa tải được lớp"}
        actions={
          <>
            <Button onClick={reload}>Thử lại</Button>
            <Link href="/" className={buttonVariants({ variant: "secondary" })}>
              Về trang chủ
            </Link>
          </>
        }
      >
        <p>{errorText(error)}</p>
      </Notice>
    );
  if (!data) return <p className="loading text-muted-foreground">Đang tìm lớp…</p>;

  async function join() {
    setBusy(true);
    setFailure("");
    try {
      await api("/classes", { method: "POST", body: { code } });
      router.push("/lop-dang-hoc");
    } catch (error) {
      setFailure(errorText(error));
      if (errorCode(error) === "not_signed_in") reload();
    }
    setBusy(false);
  }

  return (
    <Notice
      title={data.title}
      actions={
        data.joined ? (
          <Link href="/lop-dang-hoc" className={buttonVariants()}>
            Mở lớp
          </Link>
        ) : data.signedIn ? (
          <Button onClick={join} disabled={busy}>
            Vào lớp
          </Button>
        ) : (
          <Link href={`/login?next=${encodeURIComponent(`/lop/${data.code}`)}`} className={buttonVariants()}>
            Đăng nhập để vào lớp
          </Link>
        )
      }
    >
      <p>Lớp của {data.owner}.</p>
      {data.joined ? (
        <p>Bạn đã ở trong lớp này.</p>
      ) : (
        <p>Khi vào lớp, giáo viên thấy họ tên, email hoặc tên đăng nhập, và điểm các bài được giao của bạn.</p>
      )}
      <p role="alert" className="mt-2 font-medium text-destructive">
        {failure}
      </p>
    </Notice>
  );
}
