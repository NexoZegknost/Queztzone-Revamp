"use client";

import { useState, type FormEvent } from "react";
import { LoadError } from "@/components/bank/load-error";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useApi } from "@/hooks/use-api";
import { api, errorText } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { type Invitation, type OwnExam, readEmails } from "@/lib/manage";
import { card } from "./fields";

const STATUS: Record<Invitation["status"], string> = {
  waiting: "Chờ gửi",
  invited: "Đã mời",
  reminded: "Đã nhắc",
  submitted: "Đã nộp",
  declined: "Không nhận thư",
};

export function Invitations({ id, exam }: { id: string; exam: OwnExam }) {
  const { data, error, reload } = useApi<{ invitations: Invitation[]; leftToday: number }>(
    `/manage/exams/${id}/invitations`,
  );
  const [text, setText] = useState("");
  const [message, setMessage] = useState<{ text: string; bad?: boolean }>();
  const [busy, setBusy] = useState(false);
  const [now] = useState(Date.now);
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <p className="loading text-muted-foreground">Đang tải danh sách mời…</p>;
  const closed = !!exam.closesAt && Date.parse(exam.closesAt) <= now;
  const waiting = data.invitations.filter((i) => i.status === "waiting").length;

  async function run(path: string, method: "POST" | "DELETE", body?: unknown) {
    setBusy(true);
    setMessage(undefined);
    try {
      return await api<{ added?: number }>(path, { method, body });
    } catch (error) {
      setMessage({ text: errorText(error), bad: true });
    } finally {
      setBusy(false);
      reload();
    }
  }

  async function invite(event: FormEvent) {
    event.preventDefault();
    const { emails, invalid } = readEmails(text);
    if (invalid.length) return setMessage({ text: `Địa chỉ không hợp lệ: ${invalid.join(", ")}`, bad: true });
    if (!emails.length) return setMessage({ text: "Nhập ít nhất một email.", bad: true });
    if (!confirm(`Gửi thư mời tới ${emails.length} người?`)) return;
    const result = await run(`/manage/exams/${id}/invitations`, "POST", { emails });
    if (!result) return;
    setText("");
    setMessage({ text: `Đã thêm ${result.added} người.` });
  }

  return (
    <div className="space-y-4">
      {(exam.access === "private" || closed) && (
        <p className="rounded-[14px] bg-accent px-3.5 py-2.5">
          {closed
            ? "Bài đã đóng nên thư mời không được gửi."
            : "Bài đang riêng tư. Thư mời chờ tới khi bạn công bố bài."}
        </p>
      )}
      <form onSubmit={invite} className={card}>
        <label className="block">
          <span className="mb-1.5 block font-semibold">Email người được mời</span>
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            className="min-h-28"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby="invite-hint"
          />
        </label>
        <p id="invite-hint" className="mt-1 mb-4 text-sm text-muted-foreground">
          Dán nhiều email một lúc, cách nhau bằng dấu phẩy hoặc xuống dòng, tối đa 200 người mỗi bài. Thư đi trong
          khoảng 30 phút. Ai chưa nộp được nhắc một lần trong 24 giờ cuối trước giờ đóng.
        </p>
        <Button type="submit" disabled={busy} className="min-h-12">
          Mời
        </Button>
        <p role="status" className={`mt-2 font-medium wrap-anywhere ${message?.bad ? "text-destructive" : "text-success"}`}>
          {message?.text}
        </p>
      </form>
      <section className={card}>
        <h2 className="text-xl font-bold">Danh sách ({data.invitations.length})</h2>
        <p className="mb-2 text-muted-foreground">
          Hôm nay bạn còn gửi được {data.leftToday} thư mời.
          {waiting > data.leftToday && " Số thư vượt quá sẽ được gửi dần trong hôm sau."}
        </p>
        <ul className="divide-y">
          {data.invitations.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
              <div className="min-w-0 flex-[1_1_220px]">
                <p className="font-medium wrap-anywhere">{i.email}</p>
                <p className="text-sm text-muted-foreground">
                  {STATUS[i.status]}
                  {i.status === "invited" && ` lúc ${dateTime(i.invitedAt!)}`}
                  {i.status === "reminded" && ` lúc ${dateTime(i.remindedAt!)}`}
                </p>
              </div>
              {(i.status === "invited" || i.status === "reminded") && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  aria-label={`Gửi lại cho ${i.email}`}
                  onClick={() => run(`/manage/invitations/${i.id}/resend`, "POST")}
                >
                  Gửi lại
                </Button>
              )}
              {i.status !== "declined" && (
                <Button
                  variant="ghost"
                  disabled={busy}
                  aria-label={`Xóa ${i.email}`}
                  onClick={() => {
                    if (confirm(`Xóa ${i.email} khỏi danh sách? Mã làm bài chưa dùng của người này cũng bị xóa.`))
                      run(`/manage/invitations/${i.id}`, "DELETE");
                  }}
                >
                  Xóa
                </Button>
              )}
            </li>
          ))}
        </ul>
        {!data.invitations.length && <p className="text-muted-foreground">Chưa mời ai.</p>}
      </section>
    </div>
  );
}
