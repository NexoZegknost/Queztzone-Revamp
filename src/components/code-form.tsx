"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, errorText } from "@/lib/api";

type Found = { kind: "exam" | "resume" | "joinkey"; examCode: string };

/** Một ô cho cả mã bài kiểm tra, mã làm bài và mã làm tiếp. */
export function CodeForm({ label, hint }: { label: string; hint: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const code = String(new FormData(form).get("code")).trim();
    if (!code) return setError("Nhập mã để vào bài.");
    setBusy(true);
    setError("");
    try {
      const { kind, examCode } = await api<Found>("/codes", { method: "POST", body: { code } });
      form.reset();
      if (kind === "resume") router.push(`/bai/${examCode}/lam-bai`);
      else router.push(`/bai/${examCode}${kind === "joinkey" ? `?joinkey=${encodeURIComponent(code)}` : ""}`);
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor="ma-bai" className="text-xl font-bold">
        {label}
      </label>
      <p id="ma-bai-goi-y" className="mt-1 mb-4 text-muted-foreground">
        {hint}
      </p>
      <div className="flex flex-wrap gap-2.5">
        <Input
          id="ma-bai"
          name="code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={!!error}
          aria-describedby="ma-bai-loi ma-bai-goi-y"
          className="flex-[1_1_11rem] uppercase"
        />
        <Button type="submit" disabled={busy} className="min-h-12">
          Vào bài
        </Button>
      </div>
      <p id="ma-bai-loi" role="alert" className="mt-1.5 font-medium text-destructive">
        {error}
      </p>
    </form>
  );
}
