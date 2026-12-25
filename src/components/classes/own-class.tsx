"use client";

import { XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState, type FormEvent } from "react";
import { LoadError } from "@/components/bank/load-error";
import { card, textLink, Toggle } from "@/components/manage/fields";
import { CopyButton, Share } from "@/components/manage/share";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useApi } from "@/hooks/use-api";
import { api, errorText } from "@/lib/api";
import { average, type ClassResult, classUrl, type OwnClass } from "@/lib/classes";
import { dateTime, modeNames, points } from "@/lib/format";
import { type ListedExam, status } from "@/lib/manage";

type Run = (path: string, method: "POST" | "PUT" | "DELETE", body?: unknown) => Promise<boolean>;

export function OwnClassPage({ params }: Pick<PageProps<"/lop-hoc/[id]">, "params">) {
  const { id } = use(params);
  const path = `/manage/classes/${encodeURIComponent(id)}`;
  const { data, error, reload } = useApi<OwnClass>(path);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <p className="loading text-muted-foreground">Đang tải lớp học…</p>;

  const run: Run = async (sub, method, body) => {
    setBusy(true);
    setFailure("");
    try {
      await api(path + sub, { method, body });
      return true;
    } catch (error) {
      setFailure(errorText(error));
      return false;
    } finally {
      setBusy(false);
      reload();
    }
  };
  const settings = { title: data.title, open: data.open };

  return (
    <>
      <Link href="/lop-hoc" className={textLink}>
        Lớp học
      </Link>
      <div className="mt-1 mb-4 flex flex-wrap items-start justify-between gap-3">
        <h1 className="min-w-0 text-[28px]/tight font-extrabold wrap-anywhere">{data.title}</h1>
        <EditClass key={data.title} title={data.title} path={path} onSave={(title) => run("", "PUT", { ...settings, title })} />
      </div>
      {failure && (
        <p role="alert" className="mb-3 rounded-[14px] bg-destructive-muted px-4 py-3 font-medium text-destructive">
          {failure}
        </p>
      )}
      <div className="space-y-4">
        <section className={card}>
          <h2 className="text-xl font-bold">Mời học sinh</h2>
          {data.open ? (
            <>
              <p className="text-muted-foreground">
                Học sinh đăng nhập rồi nhập mã này ở trang chủ, mở liên kết hoặc quét mã QR.
              </p>
              <p className="my-3 text-2xl font-bold tracking-wide">{data.code}</p>
              <div className="flex flex-wrap items-center gap-2.5">
                <Share title={data.title} code={data.code} url={classUrl(data.code)} />
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    if (confirm("Đổi mã lớp? Mã, liên kết và mã QR cũ không vào lớp được nữa. Học sinh đã vào vẫn ở trong lớp."))
                      run("", "PUT", { ...settings, newCode: true });
                  }}
                >
                  Đổi mã
                </Button>
              </div>
            </>
          ) : (
            <p className="text-muted-foreground">Mã lớp đang tắt. Học sinh đã vào vẫn ở trong lớp.</p>
          )}
          <div className="mt-2">
            <Toggle
              label="Nhận học sinh mới"
              checked={data.open}
              disabled={busy}
              onChange={(open) => run("", "PUT", { ...settings, open })}
            />
          </div>
        </section>
        <Assigned data={data} busy={busy} run={run} />
        <Members data={data} busy={busy} run={run} />
      </div>
    </>
  );
}

function EditClass({ title, path, onSave }: { title: string; path: string; onSave: (title: string) => Promise<boolean> }) {
  const router = useRouter();
  const [value, setValue] = useState(title);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setOpen(false); // lỗi hiện ở đầu trang
    await onSave(value);
  }

  async function remove() {
    if (!confirm(`Xóa lớp “${title}”? Bài kiểm tra, bài làm và điểm vẫn còn trong mục Bài kiểm tra.`)) return;
    setBusy(true);
    try {
      await api(path, { method: "DELETE" });
      router.replace("/lop-hoc");
    } catch (error) {
      setError(errorText(error));
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="secondary" />}>Sửa lớp</DialogTrigger>
      <DialogContent className="text-base">
        <DialogTitle className="flex min-h-7 items-center pr-12 text-lg font-bold">Sửa lớp</DialogTitle>
        <form onSubmit={submit} className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block font-semibold">Tên lớp</span>
            <Input value={value} onChange={(e) => setValue(e.target.value)} required maxLength={200} />
          </label>
          {error && (
            <p role="alert" className="font-medium text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-between gap-2.5">
            <Button type="submit" disabled={busy}>
              Lưu
            </Button>
            <Button variant="destructive" disabled={busy} onClick={remove}>
              Xóa lớp
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

///////// Bài được giao /////////

type Props = { data: OwnClass; busy: boolean; run: Run };

function Assigned({ data, busy, run }: Props) {
  return (
    <section className={card}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <h2 className="text-xl font-bold">Bài được giao ({data.exams.length})</h2>
        <Assign assigned={data.exams.map((e) => e.id)} busy={busy} onAssign={(examIds) => run("/exams", "POST", { examIds })} />
      </div>
      {!data.exams.length && (
        <p className="text-muted-foreground">Chưa giao bài nào. Bài được giao hiện ngay trong mục Lớp đang học của học sinh.</p>
      )}
      <ul className="divide-y">
        {data.exams.map((e) => {
          const results = data.results.filter((r) => r.examId === e.id);
          const done = new Set(results.filter((r) => r.submitted).map((r) => r.memberId));
          const missing = data.members.filter((m) => !done.has(m.id));
          const emails = missing.flatMap((m) => (m.email?.includes("@") ? [m.email] : []));
          const mean = average(results);
          return (
            <li key={e.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <div className="min-w-0 flex-[1_1_240px]">
                  <h3 className="font-bold wrap-anywhere">
                    <Link href={`/bai-kiem-tra/${e.id}?muc=luot-lam`} className="outline-ring hover:underline focus-visible:outline-2">
                      {e.title}
                    </Link>
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {modeNames[e.mode]}. {status(e)}.{e.closesAt && ` Hạn nộp ${dateTime(e.closesAt)}.`}
                  </p>
                  {e.access === "private" && (
                    <p className="text-sm font-medium">Bài đang riêng tư nên học sinh chưa thấy. Công bố bài để cả lớp làm được.</p>
                  )}
                </div>
                <p>
                  <b>
                    {done.size}/{data.members.length}
                  </b>{" "}
                  đã nộp
                  {mean !== null && `, trung bình ${mean}%`}
                </p>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={busy}
                  aria-label={`Bỏ giao ${e.title}`}
                  onClick={() => {
                    if (confirm(`Bỏ giao “${e.title}” khỏi lớp? Bài kiểm tra và bài làm vẫn còn.`)) run(`/exams/${e.id}`, "DELETE");
                  }}
                >
                  <XIcon />
                </Button>
              </div>
              {missing.length > 0 && (
                <details className="mt-1">
                  <summary className="w-fit cursor-pointer py-1 font-medium">{missing.length} người chưa nộp</summary>
                  <p className="my-2 wrap-anywhere">{missing.map((m) => m.name).join(", ")}</p>
                  {emails.length > 0 && <CopyButton text={emails.join("\n")}>Sao chép email</CopyButton>}
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Assign({
  assigned,
  busy,
  onAssign,
}: {
  assigned: string[];
  busy: boolean;
  onAssign: (ids: string[]) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button disabled={busy} />}>Giao bài</DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto text-base sm:max-w-140">
        <DialogTitle className="flex min-h-7 items-center pr-12 text-lg font-bold">Giao bài cho lớp</DialogTitle>
        <ExamPicker
          assigned={assigned}
          onAssign={(ids) => {
            setOpen(false);
            return onAssign(ids);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function ExamPicker({ assigned, onAssign }: { assigned: string[]; onAssign: (ids: string[]) => void }) {
  const { data, error, reload } = useApi<{ exams: ListedExam[] }>("/manage/exams");
  const [chosen, setChosen] = useState<string[]>([]);
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <p className="loading text-muted-foreground">Đang tải bài kiểm tra…</p>;
  const exams = data.exams.filter((e) => !assigned.includes(e.id));
  if (!exams.length)
    return (
      <p>
        {data.exams.length ? "Mọi bài của bạn đã được giao cho lớp này. " : "Bạn chưa có bài kiểm tra nào. "}
        <Link href="/bai-kiem-tra/moi" className={textLink}>
          Tạo bài kiểm tra
        </Link>
      </p>
    );
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onAssign(chosen);
      }}
    >
      <p className="mb-2 text-muted-foreground">
        Giờ mở, hạn nộp và số lần làm theo thiết lập của bài. Bài cần mã làm bài thì mỗi học sinh trong lớp được làm một
        lần không cần mã.
      </p>
      <div className="mb-4 divide-y">
        {exams.map((e) => (
          <Toggle
            key={e.id}
            label={e.title}
            hint={`${modeNames[e.mode]}, ${e.questionCount} câu. ${status(e)}.${e.closesAt ? ` Hạn nộp ${dateTime(e.closesAt)}.` : ""}`}
            checked={chosen.includes(e.id)}
            onChange={(on) => setChosen(on ? [...chosen, e.id] : chosen.filter((id) => id !== e.id))}
          />
        ))}
      </div>
      <Button type="submit" disabled={!chosen.length}>
        Giao {chosen.length || ""} bài
      </Button>
    </form>
  );
}

///////// Học sinh và điểm /////////

function Members({ data, busy, run }: Props) {
  const results = new Map(data.results.map((r) => [`${r.memberId} ${r.examId}`, r]));
  const cell = "border-b px-3 py-2 text-left align-top";
  const first = `${cell} sticky left-0 z-10 min-w-36 bg-card pl-0 sm:min-w-52`;
  return (
    <section className={card}>
      <h2 className="text-xl font-bold">Học sinh ({data.members.length})</h2>
      {!data.members.length ? (
        <p className="text-muted-foreground">Chưa có ai vào lớp.</p>
      ) : (
        <>
          <p className="mb-3 text-muted-foreground">
            Điểm là của lượt cao nhất. Chỉ tính bài làm khi học sinh đã đăng nhập, bài làm với tư cách khách nằm ở trang của
            bài.
          </p>
          <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Bảng điểm của lớp">
            <table className="w-full border-separate border-spacing-0">
              <thead>
                <tr>
                  <th scope="col" className={first}>
                    Họ tên
                  </th>
                  {data.exams.map((e) => (
                    <th key={e.id} scope="col" className={`${cell} max-w-48 min-w-28 font-semibold wrap-anywhere`}>
                      {e.title}
                    </th>
                  ))}
                  {data.exams.length > 1 && (
                    <th scope="col" className={cell}>
                      Trung bình
                    </th>
                  )}
                  <th scope="col" className={cell}>
                    <span className="sr-only">Xóa khỏi lớp</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.members.map((m) => {
                  const mean = average(data.results.filter((r) => r.memberId === m.id));
                  return (
                    <tr key={m.id}>
                      <th scope="row" className={first}>
                        <span className="font-semibold wrap-anywhere">{m.name}</span>
                        <span className="block text-sm font-normal wrap-anywhere text-muted-foreground">{m.email}</span>
                      </th>
                      {data.exams.map((e) => (
                        <td key={e.id} className={cell}>
                          <Score result={results.get(`${m.id} ${e.id}`)} />
                        </td>
                      ))}
                      {data.exams.length > 1 && <td className={cell}>{mean !== null && `${mean}%`}</td>}
                      <td className={`${cell} pr-0 text-right`}>
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={busy}
                          aria-label={`Xóa ${m.name} khỏi lớp`}
                          onClick={() => {
                            if (confirm(`Xóa ${m.name} khỏi lớp? Bài làm và điểm vẫn còn ở trang của từng bài.`))
                              run(`/members/${m.id}`, "DELETE");
                          }}
                        >
                          <XIcon />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function Score({ result: r }: { result?: ClassResult }) {
  if (r && r.score !== null)
    return (
      <>
        <b>{points(r.score)}</b>
        <span className="text-muted-foreground">/{points(r.maxScore!)}</span>
      </>
    );
  if (r?.submitted) return <>Chờ chấm</>;
  return <span className="text-muted-foreground">{r?.running ? "Đang làm" : "Chưa nộp"}</span>;
}
