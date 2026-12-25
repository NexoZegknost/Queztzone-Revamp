"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, errorText } from "@/lib/api";

type Found = { kind: "exam" | "resume" | "joinkey"; examCode: string } | { kind: "class"; classCode: string };

/** Một ô cho cả mã bài kiểm tra, mã lớp, mã làm bài và mã làm tiếp. */
export function CodeForm({ label, hint, action = "Vào bài" }: { label: string; hint: string; action?: string }) {
  const id = useId();
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const code = String(new FormData(form).get("code")).trim();
    if (!code) return setError("Nhập mã trước đã.");
    setBusy(true);
    setError("");
    try {
      const found = await api<Found>("/codes", { method: "POST", body: { code } });
      form.reset();
      if (found.kind === "class") return router.push(`/lop/${found.classCode}`);
      const { kind, examCode } = found;
      if (kind === "resume") router.push(`/bai/${examCode}/lam-bai`);
      else router.push(`/bai/${examCode}${kind === "joinkey" ? `?joinkey=${encodeURIComponent(code)}` : ""}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor={id} className="text-xl font-bold">
        {label}
      </label>
      <p id={`${id}-goi-y`} className="mt-1 mb-4 text-muted-foreground">
        {hint}
      </p>
      <div className="flex flex-wrap gap-2.5">
        <Input
          id={id}
          name="code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={!!error}
          aria-describedby={`${id}-loi ${id}-goi-y`}
          className="flex-[1_1_11rem] uppercase"
        />
        <Button type="submit" disabled={busy} className="min-h-12">
          {action}
        </Button>
      </div>
      <p id={`${id}-loi`} role="alert" className="mt-1.5 font-medium text-destructive">
        {error}
      </p>
    </form>
  );
}
