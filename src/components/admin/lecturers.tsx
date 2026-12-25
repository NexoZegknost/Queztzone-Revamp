"use client";

import { useState } from "react";
import { LoadError } from "@/components/bank/load-error";
import { card } from "@/components/manage/fields";
import { Button } from "@/components/ui/button";
import { usePages } from "@/hooks/use-pages";
import { api, errorText } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { Failure, Filtered } from "./filtered";

type ListedUser = {
  id: string;
  name: string;
  username: string | null;
  email: string | null;
  pendingEmail: string | null;
  createdAt: string;
  admin: boolean;
  examCount: number;
};

const FILTERS = { pending: "Chờ duyệt", lecturer: "Đang là Lecturer", rejected: "Không được duyệt" };
type Show = keyof typeof FILTERS;

export function Lecturers() {
  return (
    <Filtered filters={FILTERS} hint="Tìm theo tên, tên đăng nhập, email">
      {(show, query) => <List key={show} show={show} query={query} />}
    </Filtered>
  );
}

function List({ show, query }: { show: Show; query: string }) {
  const { items, error, reload, more } = usePages<"users", ListedUser>(`/admin/users${query}`, "users");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  if (error) return <LoadError error={error} reload={reload} />;
  if (!items) return <p className="loading text-muted-foreground">Đang tải danh sách…</p>;

  async function decide(user: ListedUser, approved: boolean) {
    if (
      !approved &&
      !confirm(
        show === "lecturer"
          ? `Thu hồi quyền Lecturer của ${user.name}? Mọi bài đang mở của người này sẽ chuyển sang riêng tư. Câu hỏi và kết quả vẫn được giữ.`
          : `Không duyệt ${user.name} làm Lecturer?`,
      )
    )
      return;
    setBusy(true);
    setFailure("");
    try {
      await api(`/admin/users/${user.id}/lecturer`, { method: "PUT", body: { approved } });
      reload();
    } catch (error) {
      setFailure(errorText(error));
    }
    setBusy(false);
  }

  return (
    <>
      <Failure>{failure}</Failure>
      {!items.length && (
        <p className="text-muted-foreground">
          {show === "pending" ? "Không có yêu cầu nào đang chờ duyệt." : "Không có tài khoản nào."}
        </p>
      )}
      <ul className="grid gap-3">
        {items.map((u) => (
          <li key={u.id} className={`${card} flex flex-wrap items-center justify-between gap-3`}>
            <div className="min-w-0">
              <h2 className="font-bold wrap-anywhere">{u.name}</h2>
              <p className="text-sm wrap-anywhere text-muted-foreground">
                {[
                  u.username ?? "Tài khoản Google",
                  u.email,
                  u.pendingEmail && `${u.pendingEmail} (chưa xác nhận)`,
                  `đăng ký lúc ${dateTime(u.createdAt)}`,
                  u.examCount > 0 && `${u.examCount} bài kiểm tra`,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            </div>
            {u.admin ? (
              <span className="rounded-[10px] bg-muted px-3 py-1 text-sm font-semibold">Quản trị viên</span>
            ) : (
              <div className="flex flex-wrap gap-2.5">
                {show !== "lecturer" && (
                  <Button disabled={busy} aria-label={`Duyệt ${u.name}`} onClick={() => decide(u, true)}>
                    Duyệt
                  </Button>
                )}
                {show !== "rejected" && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    aria-label={`${show === "lecturer" ? "Thu hồi quyền của" : "Không duyệt"} ${u.name}`}
                    onClick={() => decide(u, false)}
                  >
                    {show === "lecturer" ? "Thu hồi quyền" : "Không duyệt"}
                  </Button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {more && (
        <Button variant="ghost" className="mt-4" onClick={more}>
          Xem thêm
        </Button>
      )}
    </>
  );
}
