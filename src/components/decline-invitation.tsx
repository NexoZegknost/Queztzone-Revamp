"use client";

import { use, useState } from "react";
import { Notice } from "@/components/notice";
import { Button } from "@/components/ui/button";
import { api, errorText } from "@/lib/api";

/** Phải bấm nút, vì phần mềm quét thư hay tự mở liên kết. */
export function DeclineInvitation({ params }: Pick<PageProps<"/invitations/[id]/decline">, "params">) {
  const { id } = use(params);
  const [state, setState] = useState<"ask" | "busy" | "done">("ask");
  const [error, setError] = useState("");

  async function decline() {
    setState("busy");
    setError("");
    try {
      await api(`/invitations/${encodeURIComponent(id)}/decline`, { method: "POST" });
      setState("done");
    } catch (error) {
      setError(errorText(error));
      setState("ask");
    }
  }

  if (state === "done")
    return (
      <Notice title="Đã ngừng nhận thư">
        <p>Bạn sẽ không nhận thư mời và thư nhắc nào nữa từ giảng viên này.</p>
      </Notice>
    );
  return (
    <Notice
      title="Ngừng nhận thư mời?"
      actions={
        <Button disabled={state === "busy"} onClick={decline}>
          Ngừng nhận thư
        </Button>
      }
    >
      <p>Bạn sẽ không nhận thư mời và thư nhắc nào nữa từ giảng viên đã gửi thư này. Bạn vẫn làm bài được nếu có liên kết.</p>
      <p role="alert" className="mt-2 font-medium text-destructive">
        {error}
      </p>
    </Notice>
  );
}
