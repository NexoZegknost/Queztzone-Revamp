"use client";

import { use, useLayoutEffect, useState, type ReactNode } from "react";
import { useApi } from "@/hooks/use-api";
import { blankBody, blankQuestion, copyQuestion, type Bank, type SavedQuestion } from "@/lib/bank";
import { Editor } from "./editor";
import { LoadError } from "./load-error";

/** Next.js giữ lại trang đã rời đi. Trang soạn thì mở lại từ đầu, để không hiện nội dung cũ. */
function Fresh({ children }: { children: ReactNode }) {
  const [visit, setVisit] = useState(0);
  useLayoutEffect(() => () => setVisit((n) => n + 1), []);
  return <div key={visit}>{children}</div>;
}

const Loading = () => <p className="p-5 text-muted-foreground">Đang tải câu hỏi…</p>;
const Failed = (props: { error: unknown; reload: () => void }) => (
  <main className="px-4 py-14">
    <LoadError {...props} />
  </main>
);

export function EditQuestion({ params }: Pick<PageProps<"/ngan-hang/cau/[number]">, "params">) {
  const { number } = use(params);
  return (
    <Fresh>
      <Load number={number} />
    </Fresh>
  );
}

/** ?bank=ID, hoặc ?from=số&as=single|group|new-group|copy để lấy chương, mức độ theo câu đang mở. */
export function NewQuestion({ searchParams }: Pick<PageProps<"/ngan-hang/cau-moi">, "searchParams">) {
  const { bank, from, as } = use(searchParams);
  return (
    <Fresh key={`${bank} ${from} ${as}`}>
      {from ? <Load number={String(from)} as={String(as)} /> : <LoadBank bankId={String(bank)} as={String(as)} />}
    </Fresh>
  );
}

function Load({ number, as }: { number: string; as?: string }) {
  const { data, error, reload } = useApi<SavedQuestion>(`/questions/${encodeURIComponent(number)}`);
  if (error) return <Failed error={error} reload={reload} />;
  if (!data) return <Loading />;
  return <LoadBank bankId={data.bankId} from={data} as={as} />;
}

function LoadBank({ bankId, from, as }: { bankId: string; from?: SavedQuestion; as?: string }) {
  const { data, error, reload } = useApi<{ banks: Bank[] }>("/banks");
  if (error) return <Failed error={error} reload={reload} />;
  if (!data) return <Loading />;
  const bank = data.banks.find((b) => b.id === bankId) ?? data.banks[0];
  if (!bank) return <Failed error={null} reload={reload} />;
  if (from && !as) return <Editor bank={bank} saved={from} initial={from} />;

  // Câu trong nhóm không có chương riêng, nên câu đơn mới lấy chương và mức độ của nhóm.
  const like = {
    chapterId: from?.group?.chapterId ?? from?.chapterId ?? null,
    level: from?.level ?? null,
  };
  const group =
    as === "new-group"
      ? { id: null, prompt: "", ...like }
      : as === "group" || as === "copy"
        ? (from?.group ?? null)
        : null;
  const initial = as === "copy" && from ? copyQuestion(from) : blankQuestion({ ...like, group }, blankBody(from?.type));
  return <Editor bank={bank} initial={initial} siblings={group?.id ? from!.siblings : []} />;
}
