"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, useEffect, useLayoutEffect, useState } from "react";
import { Content } from "@/components/content";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useApi } from "@/hooks/use-api";
import { api, errorText } from "@/lib/api";
import { LEVELS, STATUS, TYPE, type Bank, type Banks, type ListedQuestion, type QuestionList, type SharedBank } from "@/lib/bank";
import { summary } from "@/lib/question-text";
import { cn } from "@/lib/utils";
import { BankForm, BankFormTitle } from "./bank-dialog";
import { LoadError } from "./load-error";
import { ShareBank } from "./share-bank";

const PAGE = 100;
const FILTERS = ["q", "chapter", "level", "type", "status"] as const;

/** Bộ lọc nằm trên địa chỉ trang, nên còn nguyên khi quay lại từ trang soạn. */
function setQuery(change: Record<string, string>) {
  const query = new URLSearchParams(location.search);
  for (const [name, value] of Object.entries(change)) {
    if (value) query.set(name, value);
    else query.delete(name);
  }
  history.replaceState(null, "", `?${query}`);
}

export function BankPage() {
  const { data, error, reload } = useApi<Banks>("/banks");
  const wanted = useSearchParams().get("bank");
  const [dialog, setDialog] = useState<"edit" | "new" | null>(null);
  useLayoutEffect(() => () => setDialog(null), []);

  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <p className="loading text-muted-foreground">Đang tải ngân hàng câu hỏi…</p>;
  const shared = data.shared.find((b) => b.id === wanted) ?? (data.banks.length ? undefined : data.shared[0]);
  const bank = shared ?? data.banks.find((b) => b.id === wanted) ?? data.banks[0];
  const pick = (id: string) => setQuery({ bank: id, q: "", chapter: "", level: "", type: "", status: "" });

  if (!bank)
    return (
      <>
        <h1 className="mb-5 text-[28px]/tight font-extrabold">Ngân hàng câu hỏi</h1>
        <section className="max-w-160 rounded-[18px] border bg-card p-5.5">
          <h2 className="text-xl font-bold">Tạo ngân hàng đầu tiên</h2>
          <p className="mt-1 mb-4 text-muted-foreground">
            Ngân hàng chứa câu hỏi của một môn hoặc một khóa học, chia theo chương và mức độ.
          </p>
          <BankForm
            onSaved={(id) => {
              pick(id);
              reload();
            }}
          />
        </section>
      </>
    );

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px]/tight font-extrabold">Ngân hàng câu hỏi</h1>
        <div className={cn("flex flex-wrap gap-2.5", shared && "hidden")}>
          <Link href={`/ngan-hang/nhap?bank=${bank.id}`} className={buttonVariants({ variant: "secondary" })}>
            Nhập nhiều câu
          </Link>
          <Link href={`/ngan-hang/cau-moi?bank=${bank.id}&as=new-group`} className={buttonVariants({ variant: "secondary" })}>
            Thêm nhóm câu
          </Link>
          <Link href={`/ngan-hang/cau-moi?bank=${bank.id}`} className={buttonVariants()}>
            Thêm câu hỏi
          </Link>
        </div>
      </div>
      <div className="mb-5 flex flex-wrap gap-2.5">
        <NativeSelect
          aria-label="Chọn ngân hàng"
          value={bank.id}
          onChange={(e) => (e.target.value === "new" ? setDialog("new") : pick(e.target.value))}
          className="flex-[0_1_300px] font-semibold"
        >
          {data.banks.map((b) => (
            <option key={b.id} value={b.id}>
              {b.title}
            </option>
          ))}
          {data.shared.length > 0 && (
            <optgroup label="Được chia sẻ với bạn">
              {data.shared.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title} ({b.owner})
                </option>
              ))}
            </optgroup>
          )}
          <option value="new">Tạo ngân hàng mới…</option>
        </NativeSelect>
        {shared ? (
          <LeaveBank
            bank={shared}
            onLeft={() => {
              pick("");
              reload();
            }}
          />
        ) : (
          <>
            <Button variant="secondary" className="min-h-12" onClick={() => setDialog("edit")}>
              Sửa tên và chương
            </Button>
            <ShareBank key={bank.id} bank={bank} />
          </>
        )}
      </div>
      {shared && (
        <p className="mb-4 rounded-[14px] bg-accent px-3.5 py-2.5">
          {shared.owner} chia sẻ ngân hàng này với bạn. Bạn xem được đáp án nhưng không sửa được. Chọn câu rồi chép về ngân hàng của
          bạn để dùng trong gói câu hỏi.
        </p>
      )}
      <Questions key={bank.id} bank={bank} copyTo={shared && data.banks} />
      <Dialog open={!!dialog} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto text-base sm:max-w-130">
          <BankFormTitle bank={dialog === "new" ? undefined : bank} />
          <BankForm
            bank={dialog === "new" ? undefined : bank}
            onSaved={(id) => {
              setDialog(null);
              if (id !== bank.id) pick(id);
              reload();
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function LeaveBank({ bank, onLeft }: { bank: SharedBank; onLeft: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  async function leave() {
    if (!confirm(`Bỏ “${bank.title}” khỏi danh sách của bạn? Các câu bạn đã chép vẫn còn.`)) return;
    setBusy(true);
    try {
      await api(`/banks/${bank.id}/shares/me`, { method: "DELETE" });
      onLeft();
    } catch (error) {
      setFailure(errorText(error));
    }
    setBusy(false);
  }
  return (
    <>
      <Button variant="secondary" className="min-h-12" disabled={busy} onClick={leave}>
        Bỏ khỏi danh sách
      </Button>
      {failure && (
        <p role="alert" className="self-center font-medium text-destructive">
          {failure}
        </p>
      )}
    </>
  );
}

type Undo = { text: string; before: ListedQuestion[] };

/** copyTo: các ngân hàng nhận bản sao, khi đang xem ngân hàng của người khác. */
function Questions({ bank, copyTo }: { bank: Bank; copyTo?: Bank[] }) {
  const params = useSearchParams();
  const get = (name: string) => params.get(name) ?? "";
  const query = new URLSearchParams(FILTERS.flatMap((name) => (get(name) ? [[name, get(name)]] : []))).toString();

  const [text, setText] = useState(get("q"));
  const [more, setMore] = useState({ query, pages: 1 });
  const pages = more.query === query ? more.pages : 1;
  const [version, setVersion] = useState(0);
  const [list, setList] = useState<QuestionList>();
  const [error, setError] = useState<unknown>();
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [undo, setUndo] = useState<Undo>();
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  const searched = get("q");
  useEffect(() => {
    if (text.trim() === searched) return;
    const timer = setTimeout(() => setQuery({ q: text.trim() }), 300);
    return () => clearTimeout(timer);
  }, [text, searched]);

  useEffect(() => {
    let live = true;
    Promise.all(
      Array.from({ length: pages }, (_, i) =>
        api<QuestionList>(`/banks/${bank.id}/questions?${query}&offset=${i * PAGE}`),
      ),
    ).then(
      (parts) => {
        if (!live) return;
        setError(undefined);
        setList({
          questions: parts.flatMap((p) => p.questions),
          groups: parts.flatMap((p) => p.groups),
          total: parts[0].total,
        });
      },
      (error) => live && setError(error),
    );
    return () => {
      live = false;
    };
  }, [bank.id, query, pages, version]);

  if (error) return <LoadError error={error} reload={() => setVersion((n) => n + 1)} />;
  if (!list) return <p className="loading text-muted-foreground">Đang tải câu hỏi…</p>;

  const { questions, groups, total } = list;
  const chosen = questions.filter((q) => picked.has(q.number));
  const archived = get("status") === "archived";
  const chapterOf = (id: string | null) => bank.chapters.find((c) => c.id === id)?.title ?? "Chưa xếp chương";

  async function send(rows: ListedQuestion[], next?: Undo) {
    setBusy(true);
    setFailure("");
    try {
      await api(`/banks/${bank.id}/questions`, {
        method: "PATCH",
        body: { questions: rows.map(({ number, chapterId, level, status }) => ({ number, chapterId, level, status })) },
      });
      setUndo(next);
      setPicked(new Set());
      setVersion((n) => n + 1);
    } catch (error) {
      setFailure(errorText(error));
    }
    setBusy(false);
  }
  async function copy(to: string) {
    setBusy(true);
    setFailure("");
    setNotice("");
    try {
      const { copied, skipped } = await api<{ copied: number; skipped: number }>(`/banks/${to}/copy`, {
        method: "POST",
        body: { from: bank.id, numbers: chosen.map((q) => q.number) },
      });
      setNotice(
        `Đã chép ${copied} câu vào “${copyTo!.find((b) => b.id === to)!.title}”.` +
          (skipped ? ` Bỏ qua ${skipped} câu đã có sẵn.` : ""),
      );
      setPicked(new Set());
    } catch (error) {
      setFailure(errorText(error));
    }
    setBusy(false);
  }
  const bulk = (change: Partial<ListedQuestion>, done: string) =>
    send(
      chosen.map((q) => ({ ...q, ...change })),
      { text: `${done} ${chosen.length} câu.`, before: chosen },
    );

  const filter = (name: (typeof FILTERS)[number], label: string, options: (readonly [string, string])[]) => (
    <NativeSelect
      aria-label={label}
      value={get(name)}
      onChange={(e) => setQuery({ [name]: e.target.value })}
      className="flex-[1_1_125px] md:flex-[1_1_150px]"
    >
      {options.map(([value, text]) => (
        <option key={value} value={value}>
          {text}
        </option>
      ))}
    </NativeSelect>
  );
  const chapterOptions = bank.chapters.map((c) => [c.id, c.title] as const);

  return (
    <>
      <div role="status">
        {notice && <p className="mb-3 rounded-[14px] bg-success-muted px-4 py-3 font-medium text-success">{notice}</p>}
        {undo && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[14px] bg-foreground px-4 py-2 text-background">
            {undo.text}
            <span className="flex gap-1">
              <Button variant="ghost" disabled={busy} onClick={() => send(undo.before)}>
                Hoàn tác
              </Button>
              <Button variant="ghost" onClick={() => setUndo(undefined)}>
                Đóng
              </Button>
            </span>
          </div>
        )}
      </div>
      {failure && (
        <p role="alert" className="mb-3 rounded-[14px] bg-destructive-muted px-4 py-3 font-medium text-destructive">
          {failure}
        </p>
      )}
      <section aria-label="Danh sách câu hỏi" className="overflow-hidden rounded-[18px] border bg-card">
        <div className="flex flex-wrap gap-2.5 p-4">
          <Input
            type="search"
            aria-label="Tìm câu hỏi"
            placeholder="Tìm theo ID hoặc nội dung"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="flex-[999_1_230px]"
          />
          {filter("chapter", "Lọc theo chương", [["", "Mọi chương"], ...chapterOptions, ["none", "Chưa xếp chương"]])}
          {filter("level", "Lọc theo mức độ", [["", "Mọi mức độ"], ...LEVELS, ["none", "Chưa có mức độ"]])}
          {filter("type", "Lọc theo dạng câu", [["", "Mọi dạng"], ...Object.entries(TYPE)])}
          {filter("status", "Lọc theo trạng thái", [
            ["", "Chưa lưu trữ"],
            ["active", STATUS.active],
            ["draft", STATUS.draft],
            ...(copyTo ? [] : [["archived", STATUS.archived] as const]),
          ])}
        </div>
        {copyTo && chosen.length > 0 && (
          <div role="group" aria-label="Thao tác với các câu đã chọn" className="flex flex-wrap items-center gap-2.5 bg-accent px-4 py-3">
            <b className="mr-1.5">Đã chọn {chosen.length} câu</b>
            {copyTo.length ? (
              <NativeSelect
                aria-label="Chép vào ngân hàng"
                value=""
                disabled={busy}
                onChange={(e) => copy(e.target.value)}
                className="h-11 flex-[0_1_260px]"
              >
                <option value="">Chép vào ngân hàng…</option>
                {copyTo.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </NativeSelect>
            ) : (
              <p>Hãy tạo một ngân hàng của bạn trước, ở ô chọn ngân hàng phía trên.</p>
            )}
            <Button variant="ghost" onClick={() => setPicked(new Set())}>
              Bỏ chọn
            </Button>
            {chosen.some((q) => q.groupId) && <p className="w-full text-sm">Chép một câu trong nhóm là chép cả nhóm.</p>}
          </div>
        )}
        {!copyTo && chosen.length > 0 && (
          <div role="group" aria-label="Thao tác với các câu đã chọn" className="flex flex-wrap items-center gap-2.5 bg-accent px-4 py-3">
            <b className="mr-1.5">Đã chọn {chosen.length} câu</b>
            <NativeSelect
              aria-label="Chuyển sang chương"
              value=""
              disabled={busy}
              onChange={(e) =>
                bulk({ chapterId: e.target.value === "none" ? null : e.target.value }, "Đã chuyển chương")
              }
              className="h-11 flex-[0_1_190px]"
            >
              <option value="">Chuyển chương</option>
              {chapterOptions.map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
              <option value="none">Chưa xếp chương</option>
            </NativeSelect>
            <NativeSelect
              aria-label="Đặt mức độ"
              value=""
              disabled={busy}
              onChange={(e) => bulk({ level: Number(e.target.value) || null }, "Đã đặt mức độ cho")}
              className="h-11 flex-[0_1_170px]"
            >
              <option value="">Đặt mức độ</option>
              {LEVELS.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
              <option value="none">Chưa có mức độ</option>
            </NativeSelect>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                archived ? bulk({ status: "draft" }, "Đã khôi phục thành nháp") : bulk({ status: "archived" }, "Đã lưu trữ")
              }
            >
              {archived ? "Khôi phục thành nháp" : "Lưu trữ"}
            </Button>
            <Button variant="ghost" onClick={() => setPicked(new Set())}>
              Bỏ chọn
            </Button>
            {chosen.some((q) => q.groupId) && (
              <p className="w-full text-sm">Chuyển chương một câu trong nhóm là chuyển cả nhóm.</p>
            )}
          </div>
        )}
        {questions.length > 0 ? (
          <table className="w-full table-fixed text-left">
            <thead className="border-b text-sm text-muted-foreground">
              <tr className="*:px-2 *:py-1.5 *:font-semibold">
                <th scope="col" className="w-13">
                  <Tick
                    label="Chọn các câu đang hiện"
                    checked={chosen.length === questions.length}
                    onChange={(on) => setPicked(new Set(on ? questions.map((q) => q.number) : []))}
                  />
                </th>
                <th scope="col" className="w-16">
                  ID
                </th>
                <th scope="col">Câu hỏi</th>
                <th scope="col" className="w-40 max-md:hidden">
                  Chương
                </th>
                <th scope="col" className="w-24 max-md:hidden">
                  Mức độ
                </th>
                <th scope="col" className="w-28 max-md:hidden">
                  Trạng thái
                </th>
              </tr>
            </thead>
            <tbody>
              {questions.map((q, i) => {
                const chapter = chapterOf(q.chapterId);
                const startsGroup = q.groupId && q.groupId !== questions[i - 1]?.groupId;
                return (
                  <Fragment key={q.number}>
                    {startsGroup && (
                      <tr className="border-t bg-muted/50">
                        <td colSpan={3} className="px-4 py-2.5">
                          <b>Nhóm câu hỏi</b>
                          <Excerpt text={groups.find((g) => g.id === q.groupId)?.prompt ?? ""} empty="Chưa có phần dùng chung" />
                        </td>
                        <td colSpan={3} className="max-md:hidden" />
                      </tr>
                    )}
                    <tr className={cn("border-t *:px-2 *:py-2 *:align-top", picked.has(q.number) && "bg-accent", q.groupId && "border-l-4 border-l-ring/40")}>
                      <td>
                        <Tick
                          label={`Chọn câu #${q.number}`}
                          checked={picked.has(q.number)}
                          onChange={(on) => {
                            const next = new Set(picked);
                            if (on) next.add(q.number);
                            else next.delete(q.number);
                            setPicked(next);
                          }}
                        />
                      </td>
                      <td className="pt-4! font-semibold tabular-nums">#{q.number}</td>
                      <td>
                        <Link
                          href={`/ngan-hang/cau/${q.number}`}
                          className="flex min-h-11 items-center rounded-lg font-medium outline-ring hover:underline focus-visible:outline-2"
                        >
                          <Excerpt text={q.prompt} empty="Chưa có đề bài" />
                        </Link>
                        <p className="text-sm text-muted-foreground">
                          {TYPE[q.type]}
                          <span className="md:hidden">
                            {["", chapter, q.level ? `Mức độ ${q.level}` : "Chưa có mức độ", STATUS[q.status]].join(" · ")}
                          </span>
                        </p>
                      </td>
                      <td className="pt-4! wrap-anywhere max-md:hidden">{chapter}</td>
                      <td className="pt-4! max-md:hidden">{q.level ?? "Chưa có"}</td>
                      <td className="pt-4! max-md:hidden">{STATUS[q.status]}</td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="border-t px-4 py-7">
            <b>{query ? "Không có câu nào phù hợp" : "Ngân hàng này chưa có câu hỏi"}</b>
            <p className="mb-3.5 text-muted-foreground">
              {query ? "Thử từ khóa khác hoặc bỏ bớt điều kiện lọc." : copyTo ? "Người chia sẻ chưa thêm câu nào." : "Bấm Thêm câu hỏi để soạn câu đầu tiên."}
            </p>
            {query && (
              <Button
                variant="secondary"
                onClick={() => {
                  setText("");
                  setQuery(Object.fromEntries(FILTERS.map((name) => [name, ""])));
                }}
              >
                Bỏ lọc
              </Button>
            )}
          </div>
        )}
        <div className="flex min-h-15 flex-wrap items-center justify-between gap-2 border-t px-4 py-2">
          <span className="text-muted-foreground">
            {questions.length < total ? `Đang hiện ${questions.length} trong ${total} câu` : `${total} câu`}
          </span>
          {questions.length < total && (
            <Button variant="ghost" onClick={() => setMore({ query, pages: pages + 1 })}>
              Xem thêm
            </Button>
          )}
        </div>
      </section>
    </>
  );
}

const Excerpt = ({ text, empty }: { text: string; empty: string }) =>
  text.trim() ? (
    <Content inline text={summary(text)} className="line-clamp-2 min-w-0" />
  ) : (
    <span className="text-muted-foreground italic">{empty}</span>
  );

function Tick({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="grid size-11 cursor-pointer place-items-center">
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-5 accent-primary"
      />
    </label>
  );
}
