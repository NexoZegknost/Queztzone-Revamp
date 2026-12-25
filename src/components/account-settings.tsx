"use client";

import { useState, type ReactNode } from "react";
import { LoadError } from "@/components/bank/load-error";
import { Fresh } from "@/components/fresh";
import { card, Toggle } from "@/components/manage/fields";
import { FormError, NewPasswordFields, TextField, useForm } from "@/components/password-forms";
import { ProfileForm } from "@/components/profile-form";
import { Button } from "@/components/ui/button";
import { refresh, useApi } from "@/hooks/use-api";
import { api, errorText, type Me } from "@/lib/api";

export function AccountSettings() {
  const { data: me, error, reload } = useApi<Me>("/me");
  if (error) return <LoadError error={error} reload={reload} />;
  if (!me) return <p className="loading text-muted-foreground">Đang tải…</p>;
  return (
    <Fresh>
      <Section title="Thông tin cá nhân">
        <ProfileForm me={me} />
      </Section>
      <Section title="Mật khẩu">
        {me.username ? (
          <ChangePassword username={me.username} />
        ) : (
          <p className="text-muted-foreground">Bạn đăng nhập bằng Google nên không có mật khẩu ở đây.</p>
        )}
      </Section>
      <Section title="Thông báo">
        <Notifications me={me} />
      </Section>
    </Fresh>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={`${card} mb-5`}>
      <h2 className="mb-3.5 text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

function ChangePassword({ username }: { username: string }) {
  const [done, setDone] = useState(false);
  const { onSubmit, busy, error, mismatch } = useForm(async ({ current, password }, form) => {
    setDone(false);
    await api("/me/password", { method: "PUT", body: { current, password } });
    form.reset();
    setDone(true);
    refresh("/me"); // server bỏ địa chỉ email đang chờ xác nhận
  });
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {/* Để trình duyệt biết cập nhật mật khẩu đã lưu của tài khoản nào. */}
      <input hidden readOnly name="username" autoComplete="username" value={username} />
      <TextField label="Mật khẩu cũ" type="password" name="current" autoComplete="current-password" required />
      <NewPasswordFields mismatch={mismatch} />
      <FormError>{error}</FormError>
      <p role="status" className="font-medium text-success empty:hidden">
        {done && "Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất."}
      </p>
      <Button type="submit" disabled={busy}>
        Đổi mật khẩu
      </Button>
    </form>
  );
}

function Notifications({ me }: { me: Me }) {
  const [changed, setChanged] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean }>();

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
    <>
      <Toggle
        label="Nhận email thông báo"
        hint={
          <span className="wrap-anywhere">
            Điểm bài đã làm, thư mời, thư nhắc hạn và tổng kết bài nộp
            {me.email ? `, gửi tới ${me.email}.` : ". Cần một email đã xác nhận."}
          </span>
        }
        checked={!!me.email && (changed ?? me.emailNotifications)}
        disabled={busy || !me.email}
        onChange={save}
      />
      <p role="status" className={`mt-1 font-medium ${message?.bad ? "text-destructive" : "text-success"}`}>
        {message?.text}
      </p>
    </>
  );
}
