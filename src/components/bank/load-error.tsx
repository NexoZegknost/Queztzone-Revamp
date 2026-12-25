"use client";

import Link from "next/link";
import { redirect, usePathname } from "next/navigation";
import { Notice } from "@/components/notice";
import { Button, buttonVariants } from "@/components/ui/button";
import { useApi } from "@/hooks/use-api";
import { errorCode, errorText, type Me } from "@/lib/api";

/** Trang của giáo viên không tải được: khách thì sang trang đăng nhập. */
export function LoadError({ error, reload }: { error: unknown; reload: () => void }) {
  const pathname = usePathname();
  const code = errorCode(error);
  const here = encodeURIComponent(pathname + location.search);
  if (code === "not_signed_in") redirect(`/login?next=${here}`);
  if (code === "lecturer_only") return <LecturerOnly here={here} />;
  if (code === "admin_only")
    return (
      <Notice title="Trang này dành cho quản trị viên">
        <p>Tài khoản đang đăng nhập không có quyền quản trị.</p>
      </Notice>
    );
  if (code === "question_not_found" || code === "bank_not_found")
    return (
      <Notice
        title="Không tìm thấy câu hỏi này"
        actions={
          <Link href="/ngan-hang" className={buttonVariants()}>
            Về ngân hàng câu hỏi
          </Link>
        }
      >
        <p>{errorText(error)}</p>
      </Notice>
    );
  return (
    <Notice title="Chưa tải được trang" actions={<Button onClick={reload}>Thử lại</Button>}>
      <p>{errorText(error)}</p>
    </Notice>
  );
}

function LecturerOnly({ here }: { here: string }) {
  const { data: me } = useApi<Me>("/me");
  if (!me) return null;
  if (me.lecturerRequest)
    return (
      <Notice title={me.lecturerRequest === "pending" ? "Yêu cầu làm Lecturer đang chờ duyệt" : "Trang này dành cho giáo viên"}>
        <p>
          {me.lecturerRequest === "pending"
            ? "Quản trị viên duyệt xong thì trang này mở được. Trong lúc chờ, bạn vẫn làm bài như thường."
            : "Quản trị viên không duyệt tài khoản này làm Lecturer. Bạn vẫn làm bài như thường."}
        </p>
      </Notice>
    );
  return (
    <Notice
      title="Trang này dành cho giáo viên"
      actions={
        <Link href={`/welcome?next=${here}`} className={buttonVariants()}>
          Trở thành Lecturer
        </Link>
      }
    >
      <p>Tài khoản của bạn đang là Learner. Hãy xin làm Lecturer để soạn câu hỏi.</p>
    </Notice>
  );
}
