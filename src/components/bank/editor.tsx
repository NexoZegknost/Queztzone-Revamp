"use client";

import { ArrowLeftIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ComponentProps } from "react";
import { Notice } from "@/components/notice";
import { SettingsMenu } from "@/components/settings-menu";
import { Button, buttonVariants } from "@/components/ui/button";
import { useApi } from "@/hooks/use-api";
import { api, errorText, type QuestionType } from "@/lib/api";
import { isNumber } from "@/lib/answer";
import {
  blankBody,
  missingParts,
  optionsOf,
  STATUS,
  TYPE,
  type Bank,
  type BankQuestion,
  type Body,
  type Saved,
  type SavedQuestion,
} from "@/lib/bank";
import { cn } from "@/lib/utils";
import { SimilarQuestions, SuggestExplanation } from "./ai-help";
import { BlankFields, MakeBlank } from "./blanks";
import { ChapterSelect, LevelSelect } from "./chapter-select";
import { EXPLANATION, Field, panelForFormula, PROMPT, SHARED, type OpenPanel } from "./field";
import { MentionWarning, MultipleChoiceFields } from "./multiple-choice";
import { MatchingFields } from "./matching";
import { NumericFields } from "./numeric";
import { OrderingFields } from "./ordering";
import { Preview } from "./preview";
import { TrueFalseFields } from "./true-false";

const inputOf = ({ type, prompt, content, answer, explanation, status, level, chapterId, group }: BankQuestion) =>
  ({ type, prompt, content, answer, explanation, status, level, chapterId, group }) as BankQuestion;

const card = "min-w-0 rounded-[18px] border bg-card p-4.5 sm:px-7 sm:py-5";
const textLink = "min-h-11 px-1.5 font-medium underline underline-offset-4";

export function Editor({
  bank,
  saved,
  initial,
  siblings = saved?.siblings ?? [],
}: {
  bank: Bank;
  /** Không có khi câu chưa lưu lần nào. */
  saved?: SavedQuestion;
  initial: BankQuestion;
  siblings?: SavedQuestion["siblings"];
}) {
  const router = useRouter();
  const [value, setValue] = useState(() => inputOf(initial));
  const [baseline, setBaseline] = useState(value);
  const [chapters, setChapters] = useState(bank.chapters);
  const [panel, setPanel] = useState<OpenPanel | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean }>();
  const [busy, setBusy] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [bodies, setBodies] = useState<Partial<Record<QuestionType, Body>>>({});

  const ai = useApi<{ enabled: boolean }>("/ai").data?.enabled && value.type === "multiple_choice";

  const number = saved?.number;
  const missing = missingParts(value);
  const dirty = useMemo(() => JSON.stringify(value) !== JSON.stringify(baseline), [value, baseline]);
  const home = `/ngan-hang?bank=${bank.id}`;
  const newFrom = (as: string) => (number ? `/ngan-hang/cau-moi?from=${number}&as=${as}` : `/ngan-hang/cau-moi?bank=${bank.id}&as=${as}`);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);

  const change = (part: Partial<Omit<BankQuestion, keyof Body>>) => {
    setValue((old) => ({ ...old, ...part }));
    setMessage(undefined);
  };
  /** Phần trả lời của đúng loại câu đang soạn. */
  const changeBody = (part: Partial<Body>) => {
    setValue((old) => ({ ...old, ...part }) as BankQuestion);
    setMessage(undefined);
  };
  /** Phần trả lời của loại cũ được giữ lại, để đổi nhầm thì đổi về được. */
  function changeType(type: QuestionType) {
    if (type === value.type) return;
    setPanel(null);
    setBodies({ ...bodies, [value.type]: { type: value.type, content: value.content, answer: value.answer } as Body });
    changeBody(bodies[type] ?? blankBody(type));
  }
  const changeGroup = (part: Partial<NonNullable<BankQuestion["group"]>>) =>
    change({ group: { ...value.group!, ...part } });

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage(undefined);
    try {
      await action();
    } catch (error) {
      setMessage({ text: errorText(error), bad: true });
      setBusy(false);
    }
  }

  function save(status: "draft" | "active") {
    if (panel) return setMessage({ text: "Bấm Chèn hoặc Hủy ở khung đang mở rồi lưu lại.", bad: true });
    if (value.type === "numeric" && value.answer.value.trim() && !isNumber(value.answer.value))
      return setMessage({ text: "Đáp án chưa phải là số.", bad: true });
    if (status === "active" && missing.length)
      return setMessage({ text: `Chưa dùng được câu này: ${missing.join(", ")}.`, bad: true });
    run(async () => {
      const next = { ...value, status };
      const result = await api<Saved>(number ? `/questions/${number}` : `/banks/${bank.id}/questions`, {
        method: number ? "PUT" : "POST",
        body: next,
      });
      // Vẫn khóa nút lưu cho tới khi sang trang của câu mới, để bấm hai lần không tạo hai câu.
      if (!number) return router.replace(`/ngan-hang/cau/${result.number}`);
      const stored = (q: BankQuestion) => ({ ...q, status, group: q.group && { ...q.group, id: result.groupId } });
      setBaseline(stored(next));
      setValue(stored); // giữ những gì vừa gõ trong lúc lưu
      setBusy(false);
      setMessage({
        text: result.newVersion
          ? "Đã lưu thành phiên bản mới. Bài cũ vẫn giữ bản cũ."
          : result.regraded
            ? `Đã lưu và chấm lại ${result.regraded} bài đã nộp.`
            : "Đã lưu.",
      });
    });
  }

  const setStatus = (status: BankQuestion["status"]) =>
    api(`/banks/${bank.id}/questions`, {
      method: "PATCH",
      body: {
        questions: [{ number, status, level: baseline.level, chapterId: baseline.group ? baseline.group.chapterId : baseline.chapterId }],
      },
    });
  // Lưu trữ trước, chỉ xóa hẳn khi rời thông báo mà không hoàn tác.
  const archive = () =>
    run(async () => {
      await setStatus("archived");
      setPanel(null);
      setRemoved(true);
      setBusy(false);
    });
  const restore = () =>
    run(async () => {
      await setStatus(baseline.status);
      setRemoved(false);
      setBusy(false);
    });
  const deleteForGood = () => {
    if (!saved!.used) api(`/questions/${number}`, { method: "DELETE", keepalive: true }).catch(() => {});
  };

  /** Liên kết hỏi lại khi còn nội dung chưa lưu. */
  const guard: Pick<ComponentProps<typeof Link>, "onNavigate"> = {
    onNavigate: (event) => {
      if (dirty && !confirm("Nội dung vừa sửa chưa được lưu. Rời trang này?")) event.preventDefault();
    },
  };

  if (removed) {
    const done = saved!.used ? "Đã lưu trữ" : "Đã xóa";
    return (
      <main className="px-4 py-14">
        <Notice
          title={`${done} câu #${number}`}
          actions={
            <>
              <Link href={home} onNavigate={deleteForGood} className={buttonVariants()}>
                Về ngân hàng câu hỏi
              </Link>
              <Button variant="outline" disabled={busy} onClick={restore}>
                Hoàn tác
              </Button>
            </>
          }
        >
          {message && <p role="alert">{message.text}</p>}
        </Notice>
      </main>
    );
  }

  const field = { panel, onPanel: setPanel };
  const step = (to: number | null | undefined, text: string) =>
    to ? (
      <Link href={`/ngan-hang/cau/${to}`} {...guard} className={cn(buttonVariants({ variant: "outline" }))}>
        {text}
      </Link>
    ) : (
      <Button variant="outline" disabled>
        {text}
      </Button>
    );
  const drafts = siblings.flatMap((s, i) => ((s.number === number ? value.status : s.status) === "draft" ? [i + 1] : []));

  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="mx-auto flex min-h-16 max-w-310 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
          <Link
            href={home}
            {...guard}
            aria-label="Về ngân hàng câu hỏi"
            className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "-ml-2")}
          >
            <ArrowLeftIcon className="size-6" />
          </Link>
          <div className="min-w-0 flex-[1_1_130px]">
            <p className="truncate text-[19px]/6 font-bold">{bank.title}</p>
            <p className="text-sm text-muted-foreground">Ngân hàng câu hỏi</p>
          </div>
          <SettingsMenu />
          <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
            {value.status !== "active" && (
              <Button variant="outline" disabled={busy} onClick={() => save("draft")}>
                Lưu nháp
              </Button>
            )}
            <Button disabled={busy} onClick={() => save("active")}>
              {value.status === "active" ? "Lưu" : "Lưu và sử dụng"}
            </Button>
          </div>
        </div>
        <div role="status">
          {message && (
            <p
              className={cn(
                "px-4 py-2.5 text-center font-medium",
                message.bad ? "bg-destructive-muted text-destructive" : "bg-success-muted text-success",
              )}
            >
              {message.text}
            </p>
          )}
        </div>
      </header>

      <div className="mx-auto max-w-310 px-4 pt-4.5 pb-14">
        <nav aria-label="Chuyển câu hỏi" className="flex flex-wrap items-center gap-2">
          {saved && (
            <>
              {step(saved.previous, "Câu trước")}
              {saved.position && (
                <span className="px-1.5 font-semibold">
                  {saved.position} / {saved.total}
                </span>
              )}
              {step(saved.next, "Câu sau")}
            </>
          )}
          <span className="ml-auto flex flex-wrap gap-2">
            <Link href={newFrom("single")} {...guard} className={cn(buttonVariants({ variant: "outline" }))}>
              Thêm câu
            </Link>
            <Link href={newFrom("new-group")} {...guard} className={cn(buttonVariants({ variant: "outline" }))}>
              Thêm nhóm câu
            </Link>
          </span>
        </nav>

        <main className="mt-4 grid items-start gap-5 min-[1000px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="grid min-w-0 gap-5">
            {value.group && (
              <section aria-label="Nhóm câu hỏi" className={card}>
                <h2 className="text-[22px] font-extrabold">Nhóm câu hỏi</h2>
                <p className="text-muted-foreground">Phần dùng chung hiện cho mọi câu trong nhóm.</p>
                <div className="my-4 flex flex-wrap gap-3.5">
                  <ChapterSelect
                    bankId={bank.id}
                    chapters={chapters}
                    onChapters={setChapters}
                    value={value.group.chapterId}
                    onChange={(chapterId) => changeGroup({ chapterId })}
                  />
                  <LevelSelect
                    label="Mức độ của nhóm"
                    value={value.group.level}
                    onChange={(level) => changeGroup({ level })}
                  />
                </div>
                <Field
                  id={SHARED}
                  label="Phần dùng chung"
                  hint="Đoạn văn, hình hoặc bảng số liệu dùng cho cả nhóm"
                  rows={4}
                  value={value.group.prompt}
                  onChange={(prompt) => changeGroup({ prompt })}
                  {...field}
                />
                <h3 className="mt-4.5 text-[17px] font-bold">Các câu trong nhóm</h3>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {siblings.map((s, i) => (
                    <Link
                      key={s.number}
                      href={`/ngan-hang/cau/${s.number}`}
                      {...guard}
                      aria-label={`Câu ${i + 1} trong nhóm, #${s.number}, ${STATUS[s.number === number ? value.status : s.status]}`}
                      aria-current={s.number === number ? "page" : undefined}
                      className={cn(
                        "grid h-11 min-w-11 place-items-center rounded-xl border-2 border-input px-3 font-bold aria-[current=page]:border-ring aria-[current=page]:bg-accent",
                        drafts.includes(i + 1) && "border-dashed",
                      )}
                    >
                      {i + 1}
                    </Link>
                  ))}
                  {!number && (
                    <span className="grid h-11 place-items-center rounded-xl border-2 border-dashed border-ring bg-accent px-3 font-bold">
                      Câu mới
                    </span>
                  )}
                  {number && (
                    <Link href={newFrom("group")} {...guard} className={cn(buttonVariants({ variant: "outline" }))}>
                      Thêm câu vào nhóm
                    </Link>
                  )}
                </div>
                {!number ? (
                  <p className="mt-2.5 text-muted-foreground">Lưu câu này trước rồi thêm câu khác vào nhóm.</p>
                ) : (
                  drafts.length > 0 && (
                    <p className="mt-2.5 font-medium">
                      <TriangleAlertIcon aria-hidden className="mr-1.5 inline size-4.5 align-text-bottom" />
                      Câu {drafts.join(", ")} còn là nháp nên cả nhóm chưa được bốc vào bài kiểm tra.
                    </p>
                  )
                )}
              </section>
            )}

            <section aria-label="Soạn câu hỏi" className={card}>
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
                <h1 className="text-[28px]/tight font-extrabold">{number ? `Câu #${number}` : "Câu hỏi mới"}</h1>
                <span className="mr-auto rounded-[10px] bg-muted px-3 py-1 font-semibold">{STATUS[value.status]}</span>
                {number && (
                  <>
                    <Link href={newFrom("copy")} {...guard} className={cn(textLink, "inline-flex items-center")}>
                      Nhân bản
                    </Link>
                    {value.status !== "archived" && (
                      <button type="button" disabled={busy} onClick={archive} className={cn(textLink, "text-destructive")}>
                        {saved!.used ? "Lưu trữ" : "Xóa"}
                      </button>
                    )}
                  </>
                )}
              </div>
              {saved?.used && (
                <p className="mt-2.5 rounded-[14px] bg-accent px-3.5 py-2.5">
                  Câu này đã có người làm. Sửa đề bài, phương án hoặc cách chấm sẽ tạo phiên bản mới với cùng ID, bài cũ vẫn giữ bản
                  cũ và điểm cũ. Chỉ sửa đáp án đúng thì bài đã nộp được chấm lại.
                </p>
              )}
              {value.status === "archived" && (
                <p className="mt-2.5 rounded-[14px] bg-accent px-3.5 py-2.5">
                  Câu này đã lưu trữ. Lưu lại thì câu trở về ngân hàng.
                </p>
              )}
              {missing.length > 0 && <p className="mt-1.5 text-muted-foreground">Chưa soạn xong: {missing.join(", ")}.</p>}

              <fieldset className="mt-4">
                <legend className="mb-1.5 text-[17px] font-bold">Loại câu</legend>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(TYPE) as QuestionType[]).map((type) => (
                    <Button
                      key={type}
                      variant="outline"
                      aria-pressed={value.type === type}
                      onClick={() => changeType(type)}
                      className="font-medium aria-pressed:border-ring aria-pressed:bg-accent"
                    >
                      {TYPE[type]}
                    </Button>
                  ))}
                </div>
              </fieldset>
              <div className="mt-4 flex flex-wrap gap-3.5">
                {!value.group && (
                  <ChapterSelect
                    bankId={bank.id}
                    chapters={chapters}
                    onChapters={setChapters}
                    value={value.chapterId}
                    onChange={(chapterId) => change({ chapterId })}
                  />
                )}
                <LevelSelect
                  label={value.group ? "Mức độ riêng, để tham khảo" : "Mức độ"}
                  value={value.level}
                  onChange={(level) => change({ level })}
                />
              </div>
              <div className="mt-5 space-y-6">
                <Field
                  id={PROMPT}
                  label="Đề bài"
                  hint="Nhập đề bài. Công thức đặt giữa hai dấu $"
                  rows={3}
                  value={value.prompt}
                  onChange={(prompt) => change({ prompt })}
                  {...field}
                  tools={
                    value.type === "fill_blank" && (
                      <MakeBlank
                        prompt={value.prompt}
                        disabled={!!panel}
                        onMake={(prompt, id, text) => {
                          change({ prompt });
                          changeBody({ answer: { blanks: { ...value.answer.blanks, [id]: [text] } } });
                        }}
                      />
                    )
                  }
                />
                {value.type === "multiple_choice" ? (
                  <MultipleChoiceFields value={value} onChange={changeBody} {...field} />
                ) : value.type === "true_false" ? (
                  <TrueFalseFields value={value} onChange={changeBody} {...field} />
                ) : value.type === "numeric" ? (
                  <NumericFields value={value} onChange={changeBody} />
                ) : value.type === "matching" ? (
                  <MatchingFields value={value} onChange={changeBody} {...field} />
                ) : value.type === "ordering" ? (
                  <OrderingFields value={value} onChange={changeBody} {...field} />
                ) : value.type === "fill_blank" ? (
                  <BlankFields prompt={value.prompt} value={value} onChange={changeBody} />
                ) : (
                  <p className="text-muted-foreground">
                    Học sinh viết bài làm bằng chữ. Bạn chấm ở mục “Chấm tự luận” của bài kiểm tra, và bài chỉ có điểm khi
                    bạn chấm xong. Đấu trường không dùng được dạng câu này.
                  </p>
                )}
                <Field
                  id={EXPLANATION}
                  label={value.type === "essay" ? "Lời giải mẫu (không bắt buộc)" : "Giải thích (không bắt buộc)"}
                  hint={
                    value.type === "essay"
                      ? "Hiện cho bạn khi chấm, và cho học sinh khi được xem đáp án"
                      : "Lời giải hiện cho học sinh khi được xem đáp án"
                  }
                  rows={3}
                  value={value.explanation}
                  onChange={(explanation) => change({ explanation })}
                  {...field}
                  warning={
                    (value.type === "multiple_choice" || value.type === "true_false") && (
                      <MentionWarning
                        text={value.explanation}
                        fixedOrder={value.content.fixedOrder}
                        onFix={() => changeBody({ content: { ...value.content, fixedOrder: true } } as Partial<Body>)}
                      />
                    )
                  }
                />
                {ai && (
                  <SuggestExplanation
                    value={value}
                    onUse={(explanation) => {
                      if (panel?.field === EXPLANATION) setPanel(null);
                      change({ explanation });
                    }}
                  />
                )}
              </div>
            </section>
            {/* Câu mới thuộc nhóm đã lưu, nên nhóm chưa lưu thì chưa có chỗ để thêm. */}
            {ai && (!value.group || saved) && (
              <SimilarQuestions
                className={card}
                bankId={bank.id}
                value={value}
                like={value.group ? baseline : value}
              />
            )}
          </div>

          <div className="min-w-0 min-[1000px]:sticky min-[1000px]:top-24 min-[1000px]:max-h-[calc(100dvh-7rem)] min-[1000px]:overflow-y-auto">
            <Preview
              value={value}
              onFormula={(id, n) => {
                const text =
                  id === SHARED
                    ? value.group!.prompt
                    : id === PROMPT
                      ? value.prompt
                      : id === EXPLANATION
                        ? value.explanation
                        : optionsOf(value).find((o) => o.id === id)!.text;
                const next = panelForFormula(id, text, n);
                if (!next) return;
                setPanel(next);
                document.querySelector(`[data-field="${id}"]`)?.scrollIntoView({ block: "center" });
              }}
            />
          </div>
        </main>
      </div>
    </>
  );
}
