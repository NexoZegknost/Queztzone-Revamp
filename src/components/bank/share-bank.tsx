"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useApi } from "@/hooks/use-api";
import { api, errorText } from "@/lib/api";
import type { Bank } from "@/lib/bank";

/** Cho giáo viên khác xem và chép câu hỏi của ngân hàng này. */
export function ShareBank({ bank }: { bank: Bank }) {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="secondary" className="min-h-12" />}>Chia sẻ</DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto text-base sm:max-w-130">
        <DialogTitle className="pr-12 text-lg font-bold wrap-anywhere">Chia sẻ “{bank.title}”</DialogTitle>
        <People bankId={bank.id} />
      </DialogContent>
    </Dialog>
  );
}

function People({ bankId }: { bankId: string }) {
  const { data, error, reload } = useApi<{ people: { id: string; name: string; account: string }[] }>(
    `/banks/${bankId}/shares`,
  );
  const [account, setAccount] = useState("");
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setFailure("");
    try {
      await action();
      reload();
    } catch (error) {
      setFailure(errorText(error));
    }
    setBusy(false);
  }
  const add = (event: FormEvent) => {
    event.preventDefault();
    run(async () => {
      await api(`/banks/${bankId}/shares`, { method: "POST", body: { account } });
      setAccount("");
    });
  };

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground">
        Người được chia sẻ xem được mọi câu chưa lưu trữ, kể cả đáp án và lời giải, và chép được về ngân hàng của họ. Họ không
        sửa được câu của bạn.
      </p>
      <form onSubmit={add} className="flex flex-wrap items-end gap-2.5">
        <label className="min-w-0 flex-[1_1_220px]">
          <span className="mb-1.5 block font-semibold">Tên đăng nhập hoặc email của giáo viên</span>
          <Input value={account} onChange={(e) => setAccount(e.target.value)} autoCapitalize="none" autoComplete="off" required maxLength={320} />
        </label>
        <Button type="submit" disabled={busy} className="min-h-12">
          Thêm
        </Button>
      </form>
      {(failure || !!error) && (
        <p role="alert" className="font-medium text-destructive">
          {failure || errorText(error)}
        </p>
      )}
      {data &&
        (data.people.length ? (
          <ul aria-label="Người được chia sẻ" className="divide-y">
            {data.people.map((person) => (
              <li key={person.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 wrap-anywhere">
                  <b>{person.name}</b>
                  <span className="block text-sm text-muted-foreground">{person.account}</span>
                </span>
                <Button
                  variant="ghost"
                  className="text-destructive"
                  disabled={busy}
                  aria-label={`Ngừng chia sẻ với ${person.name}`}
                  onClick={() => run(() => api(`/banks/${bankId}/shares/${person.id}`, { method: "DELETE" }))}
                >
                  Ngừng chia sẻ
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">Chưa chia sẻ với ai.</p>
        ))}
      <p className="text-sm text-muted-foreground">Ngừng chia sẻ thì họ không xem được nữa, còn các câu đã chép vẫn là của họ.</p>
    </div>
  );
}
