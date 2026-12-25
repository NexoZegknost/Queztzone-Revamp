"use client";

import { useState } from "react";
import { LoadError } from "@/components/bank/load-error";
import { card, Toggle } from "@/components/manage/fields";
import { useApi } from "@/hooks/use-api";
import { api, errorText, type Me } from "@/lib/api";

export function AccountSettings() {
  const { data: me, error, reload } = useApi<Me>("/me");
  const [changed, setChanged] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean }>();
  if (error) return <LoadError error={error} reload={reload} />;
  if (!me) return <p className="loading text-muted-foreground">Đang tải cài đặt…</p>;

  async function save(enabled: boolean) {
    setBusy(true);
    setMessage(undefined);
    try {
      await api("/me/notifications", { method: "PUT", body: { enabled } });
      setChanged(enabled);
      setMessage({ text: "Đã lưu." });
    } catch (error) {
      setMessage({ text: errorText(error), bad: true });
    }
    setBusy(false);
  }

  return (
    <section className={card}>
      <Toggle
        label="Nhận email thông báo"
        hint={
          <span className="wrap-anywhere">
            Điểm bài đã làm, thư mời, thư nhắc hạn và tổng kết bài nộp, gửi tới {me.email}.
          </span>
        }
        checked={changed ?? me.emailNotifications}
        disabled={busy}
        onChange={save}
      />
      <p role="status" className={`mt-1 font-medium ${message?.bad ? "text-destructive" : "text-success"}`}>
        {message?.text}
      </p>
    </section>
  );
}
