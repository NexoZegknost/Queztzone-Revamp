"use client";

import { useState } from "react";
import { LoadError } from "@/components/bank/load-error";
import { card, Cards } from "@/components/manage/fields";
import { FormError, TextField, useForm } from "@/components/password-forms";
import { Button } from "@/components/ui/button";
import { refresh, useApi } from "@/hooks/use-api";
import { api, errorText, type Me } from "@/lib/api";

const sentText = (email: string, sent: boolean) =>
  sent
    ? `Đã gửi thư xác nhận tới ${email}. Mở thư và bấm liên kết trong 24 giờ.`
    : `Chưa gửi được thư xác nhận tới ${email}. Bạn gửi lại được sau, ở trang Thông tin cá nhân.`;

/** Trang khai thông tin sau khi đăng ký, cũng là nơi Learner xin làm Lecturer. */
export function Welcome({ next }: { next: string }) {
  const { data: me, error, reload } = useApi<Me>("/me");
  if (error) return <LoadError error={error} reload={reload} />;
  if (!me) return <p className="loading text-muted-foreground">Đang tải…</p>;
  return (
    <section className={card}>
      <ProfileForm me={me} next={next} />
    </section>
  );
}

export function ProfileForm({ me, next }: { me: Me; next?: string }) {
  const [role, setRole] = useState(me.lecturerRequest === "pending" || (me.onboarded && next) ? "lecturer" : me.role);
  const [email, setEmail] = useState(me.pendingEmail ?? me.email ?? "");
  const [message, setMessage] = useState("");
  const [leaving, setLeaving] = useState(false);
  const typed = email.trim();
  const known = [me.email ?? "", me.pendingEmail].includes(typed);

  const { onSubmit, busy, error } = useForm(async ({ name, password }) => {
    setMessage("");
    const saved = await api<Me & { mailSent: boolean }>("/me", {
      method: "PUT",
      body: { name, role, email: typed, password },
    });
    const news = [
      saved.lecturerRequest === "pending" &&
        me.lecturerRequest !== "pending" &&
        "Đã gửi yêu cầu làm Lecturer. Bạn soạn bài được sau khi quản trị viên duyệt.",
      saved.pendingEmail && !known && sentText(saved.pendingEmail, saved.mailSent),
    ]
      .filter(Boolean)
      .join(" ");
    if (next && !news) return location.assign(next); // tải lại cả trang để menu nhận vai trò mới
    setMessage(news || "Đã lưu.");
    if (next) setLeaving(true);
    else refresh("/me");
  });

  async function resend() {
    setMessage("");
    const { mailSent } = await api<{ mailSent: boolean }>("/me/email", { method: "POST" }).catch((error) => {
      setMessage(errorText(error));
      return { mailSent: null };
    });
    if (mailSent !== null) setMessage(sentText(me.pendingEmail!, mailSent));
  }

  if (next && leaving)
    return (
      <div role="status" className="space-y-4">
        <p className="wrap-anywhere">{message}</p>
        <Button onClick={() => location.assign(next)}>Tiếp tục</Button>
      </div>
    );
  return (
    <form onSubmit={onSubmit} onChange={() => setMessage("")} className="space-y-4">
      <TextField
        label="Họ và tên hiển thị"
        hint="Giáo viên thấy tên này trong danh sách bài làm."
        name="name"
        autoComplete="name"
        autoCapitalize="words"
        maxLength={100}
        required
        // Người vừa đăng ký bằng mật khẩu chưa có tên, server tạm dùng tên đăng nhập.
        defaultValue={!me.onboarded && me.username ? "" : me.name}
      />
      {me.lecturerRequest === "rejected" && (
        <p className="text-muted-foreground">Quản trị viên không duyệt tài khoản này làm Lecturer. Bạn vẫn làm bài như thường.</p>
      )}
      {me.role === "learner" && me.lecturerRequest !== "rejected" && (
        <Cards
          legend="Vai trò"
          name="role"
          value={role}
          onChange={setRole}
          options={[
            { value: "learner", label: "Làm bài", hint: "Vai trò Learner. Xin làm Lecturer được sau." },
            {
              value: "lecturer",
              label: "Soạn và giao bài",
              hint:
                me.lecturerRequest === "pending"
                  ? "Vai trò Lecturer. Yêu cầu đang chờ quản trị viên duyệt."
                  : "Vai trò Lecturer, vẫn làm bài được. Cần quản trị viên duyệt.",
            },
          ]}
        />
      )}
      <TextField
        label={me.username ? "Email (không bắt buộc)" : "Email"}
        hint={
          me.username
            ? "Để nhận điểm và lấy lại mật khẩu khi quên. Không có email thì quên mật khẩu là mất tài khoản."
            : "Để nhận điểm và thông báo."
        }
        type="email"
        name="email"
        autoComplete="email"
        required={!me.username}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      {me.pendingEmail && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="wrap-anywhere">
            <b>{me.pendingEmail}</b> chưa được xác nhận{me.email && `, hiện vẫn dùng ${me.email}`}.
          </p>
          <Button type="button" variant="secondary" onClick={resend}>
            Gửi lại thư xác nhận
          </Button>
        </div>
      )}
      {me.username && me.onboarded && !known && (
        <TextField
          label="Mật khẩu hiện tại"
          hint="Cần để đổi email, vì email lấy lại được mật khẩu."
          type="password"
          name="password"
          autoComplete="current-password"
          required
        />
      )}
      <FormError>{error}</FormError>
      <p role="status" className="font-medium wrap-anywhere text-success empty:hidden">
        {message}
      </p>
      <Button type="submit" disabled={busy}>
        {next ? "Lưu và tiếp tục" : "Lưu"}
      </Button>
    </form>
  );
}
