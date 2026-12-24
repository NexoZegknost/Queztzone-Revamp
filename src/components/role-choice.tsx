"use client";

import { PencilLineIcon, SquareCheckBigIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api, errorText } from "@/lib/api";

const card =
  "flex flex-col items-start gap-1 rounded-[18px] border bg-card p-5.5 text-left outline-ring hover:bg-accent focus-visible:outline-2 disabled:opacity-50";

export function RoleChoice({ next }: { next: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function becomeLecturer() {
    setBusy(true);
    setError("");
    try {
      await api("/me/lecturer", { method: "POST" });
      location.assign(next); // tải lại cả trang để menu nhận vai trò mới
    } catch (error) {
      setError(errorText(error));
      setBusy(false);
    }
  }

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Link href={next} className={card}>
          <SquareCheckBigIcon aria-hidden className="mb-2 size-7 text-ring" />
          <span className="text-xl font-bold">Làm bài</span>
          <span className="text-muted-foreground">
            Vai trò Learner. Bạn đổi sang Lecturer được sau, trong menu tài khoản.
          </span>
        </Link>
        <button type="button" onClick={becomeLecturer} disabled={busy} className={card}>
          <PencilLineIcon aria-hidden className="mb-2 size-7 text-ring" />
          <span className="text-xl font-bold">Soạn và giao bài</span>
          <span className="text-muted-foreground">Vai trò Lecturer. Bạn vẫn làm bài được như Learner.</span>
        </button>
      </div>
      <p role="alert" className="mt-4 font-medium text-destructive">
        {error}
      </p>
    </>
  );
}
