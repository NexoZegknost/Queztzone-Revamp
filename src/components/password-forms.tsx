"use client";

import Link from "next/link";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { textLink } from "@/components/manage/fields";
import { Notice } from "@/components/notice";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, errorText } from "@/lib/api";

export function TextField({
  label,
  hint,
  error,
  ...props
}: { label: string; hint?: ReactNode; error?: string } & React.ComponentProps<typeof Input>) {
  const id = useId(); // Next.js giữ lại trang đã rời đi, nên tên ô có thể trùng
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-semibold">
        {label}
      </label>
      <Input id={id} aria-describedby={`${id}-note`} aria-invalid={!!error} {...props} />
      <p id={`${id}-note`} className="mt-1 text-sm text-muted-foreground">
        {error ? (
          <span role="alert" className="text-base font-medium text-destructive">
            {error}
          </span>
        ) : (
          hint
        )}
      </p>
    </div>
  );
}

/** Tên và thuộc tính của các ô phải giữ đúng để trình duyệt nhận ra và mời lưu mật khẩu. */
export function UsernameField({ hint }: { hint?: string }) {
  return (
    <TextField
      label="Tên đăng nhập"
      hint={hint}
      name="username"
      autoComplete="username"
      autoCapitalize="none"
      spellCheck={false}
      maxLength={30}
      required
    />
  );
}

export function NewPasswordFields({ label = "Mật khẩu mới", mismatch }: { label?: string; mismatch: boolean }) {
  const props = { type: "password", autoComplete: "new-password", minLength: 8, maxLength: 128, required: true };
  return (
    <>
      <TextField label={label} hint="Từ 8 ký tự trở lên." name="password" {...props} />
      <TextField
        label={`Nhập lại ${label.toLowerCase()}`}
        error={mismatch ? "Hai lần nhập chưa giống nhau." : undefined}
        name="again"
        {...props}
      />
    </>
  );
}

/** Gửi form: chặn khi hai mật khẩu khác nhau, khóa nút khi đang gửi, hiện lỗi của server. */
export function useForm(send: (values: Record<string, string>, form: HTMLFormElement) => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mismatch, setMismatch] = useState(false);
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const different = "again" in values && values.again !== values.password;
    setMismatch(different);
    setError("");
    if (different) return;
    setBusy(true);
    try {
      await send(values, form);
    } catch (error) {
      setError(errorText(error));
    }
    setBusy(false);
  }
  return { onSubmit, busy, error, mismatch };
}

export function FormError({ children }: { children: string }) {
  return (
    <p role="alert" className="font-medium text-destructive empty:hidden">
      {children}
    </p>
  );
}

/** Chrome và Edge hỏi lưu mật khẩu ngay. Trình duyệt khác tự hỏi khi form được gửi và trang chuyển đi. */
async function offerToSave(id: string, password: string) {
  if (!("PasswordCredential" in window)) return;
  const Credential = window.PasswordCredential as new (data: { id: string; password: string }) => Credential;
  await navigator.credentials.store(new Credential({ id, password })).catch(() => {});
}

const formClass = "space-y-4 text-left";

// Đăng nhập xong thì tải lại cả trang, để menu nhận tài khoản mới.
export function LoginForm({ next }: { next: string }) {
  const { onSubmit, busy, error } = useForm(async ({ username, password }) => {
    await api("/login", { method: "POST", body: { username, password } });
    location.assign(next);
  });
  return (
    <form onSubmit={onSubmit} className={formClass}>
      <UsernameField />
      <TextField label="Mật khẩu" type="password" name="password" autoComplete="current-password" required />
      <FormError>{error}</FormError>
      <Button type="submit" disabled={busy} className="w-full">
        Đăng nhập
      </Button>
    </form>
  );
}

export function RegisterForm({ next }: { next: string }) {
  const { onSubmit, busy, error, mismatch } = useForm(async ({ username, password }) => {
    await api("/register", { method: "POST", body: { username, password } });
    await offerToSave(username.trim().toLowerCase(), password);
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- cần tải lại cả trang
    location.assign(`/welcome?next=${encodeURIComponent(next)}`);
  });
  return (
    <form onSubmit={onSubmit} className={formClass}>
      <UsernameField hint="3 đến 30 ký tự: chữ không dấu, số và các dấu . _ -" />
      <NewPasswordFields label="Mật khẩu" mismatch={mismatch} />
      <FormError>{error}</FormError>
      <Button type="submit" disabled={busy} className="w-full">
        Đăng ký
      </Button>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [sentTo, setSentTo] = useState("");
  const { onSubmit, busy, error } = useForm(async ({ email }) => {
    await api("/password/forgot", { method: "POST", body: { email } });
    setSentTo(email);
  });
  if (sentTo)
    return (
      <div role="status" className="space-y-3 text-left">
        <p className="wrap-anywhere">
          Nếu có tài khoản đã xác nhận địa chỉ <b>{sentTo}</b>, thư kèm liên kết đặt mật khẩu mới đã được gửi tới đó. Liên
          kết dùng được trong 1 giờ.
        </p>
        <p className="text-muted-foreground">
          Không thấy thư thì xem trong mục Spam, hoặc kiểm tra xem bạn có khai địa chỉ khác không.
        </p>
      </div>
    );
  return (
    <form onSubmit={onSubmit} className={formClass}>
      <TextField
        label="Email của tài khoản"
        hint="Chỉ dùng được địa chỉ bạn đã khai và đã bấm xác nhận trong thư."
        type="email"
        name="email"
        autoComplete="email"
        required
      />
      <FormError>{error}</FormError>
      <Button type="submit" disabled={busy} className="w-full">
        {busy ? "Đang gửi…" : "Gửi liên kết"}
      </Button>
    </form>
  );
}

const linkToken = () => location.hash.slice(1);

export function ResetPasswordForm() {
  const { onSubmit, busy, error, mismatch } = useForm(async ({ password }) => {
    const { username } = await api<{ username: string }>("/password/reset", {
      method: "POST",
      body: { token: linkToken(), password },
    });
    await offerToSave(username, password);
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- cần tải lại cả trang
    location.assign("/");
  });
  return (
    <form onSubmit={onSubmit} className={formClass}>
      <NewPasswordFields mismatch={mismatch} />
      <FormError>{error}</FormError>
      <Button type="submit" disabled={busy} className="w-full">
        Đổi mật khẩu và đăng nhập
      </Button>
      <p className="text-center">
        <Link href="/forgot-password" className={textLink}>
          Gửi lại liên kết khác
        </Link>
      </p>
    </form>
  );
}

/** Phải bấm nút, vì phần mềm quét thư hay tự mở liên kết. */
export function ConfirmEmail() {
  const [done, setDone] = useState(false);
  const { onSubmit, busy, error } = useForm(async () => {
    await api("/email/confirm", { method: "POST", body: { token: linkToken() } });
    setDone(true);
  });
  if (done)
    return (
      <Notice
        title="Đã xác nhận email"
        actions={
          <Link href="/" className={buttonVariants()}>
            Về trang chủ
          </Link>
        }
      >
        <p>Từ giờ bạn nhận được điểm qua email và lấy lại được mật khẩu bằng địa chỉ này.</p>
      </Notice>
    );
  return (
    <Notice
      title="Xác nhận email"
      actions={
        <form onSubmit={onSubmit}>
          <Button type="submit" disabled={busy}>
            Đây là email của tôi
          </Button>
        </form>
      }
    >
      <p>Chỉ xác nhận nếu chính bạn đã khai địa chỉ này trên Queztzone.</p>
      <FormError>{error}</FormError>
    </Notice>
  );
}
