"use client";

import { CloudAlertIcon, CloudCheckIcon, CloudUploadIcon, HighlighterIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from "react";
import { Notice } from "@/components/notice";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { isLocked, type Attempt, type Exam } from "@/lib/api";
import { AttemptSession, type Entry, type Snapshot } from "@/lib/attempt-session";
import { missing } from "@/lib/answer";
import { clock, points } from "@/lib/format";
import {
  addHighlight,
  canHighlight,
  type Highlight,
  highlightAt,
  paintHighlights,
  readSelection,
} from "@/lib/highlight";
import { groupLabel, sheetRows, splitPages } from "@/lib/layout";
import { cn } from "@/lib/utils";
import { Arena } from "./arena";
import { Feedback, QuestionCard, SharedPrompt } from "./question";
import { ResumeCode } from "./resume-code";
import { Rules } from "./rules";
import { AnswerSheet, QuestionList } from "./sheet";

export function AttemptView({ params }: Pick<PageProps<"/bai/[code]/lam-bai">, "params">) {
  const { code } = use(params);
  return <AttemptPage key={code} code={code} />;
}

function AttemptPage({ code }: { code: string }) {
  const router = useRouter();
  const [session] = useState(() => new AttemptSession(code));
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getServerSnapshot);
  const { phase, exam, attempt } = state;

  useEffect(() => session.start(), [session]);
  useEffect(() => {
    // Next.js giữ lại trang cũ. Quay lại để làm lượt mới thì `phase` vẫn là của lượt trước, còn session đã mở lại.
    if (phase === "submitted" && session.getSnapshot().phase === phase) router.replace(`/bai/${code}/ket-qua`);
  }, [phase, session, router, code]);

  const liveAttempt = exam?.live && !!exam.attempt && !exam.attempt.submitted;
  useEffect(() => {
    if (liveAttempt) router.replace(`/bai/${code}/truc-tiep`);
  }, [liveAttempt, router, code]);

  // Theme Noel và Tết: xe tuần lộc hoặc lân chạy qua khi mở bài và trong lúc chờ.
  // Đứng đầu cả hai nhánh để không chạy lại từ đầu.
  const waiting = phase === "loading" || phase === "submitted" || state.submitting;
  const sleigh = <div aria-hidden className="flyby" data-waiting={waiting} />;

  if (exam && attempt && (phase === "open" || phase === "expired"))
    return (
      <>
        {sleigh}
        {exam.mode === "arena" ? (
          <Arena session={session} state={state} exam={exam} attempt={attempt} />
        ) : (
          <Quiz session={session} state={state} exam={exam} attempt={attempt} />
        )}
      </>
    );

  const home = (
    <Link href="/" className={buttonVariants({ variant: "secondary" })}>
      Về trang chủ
    </Link>
  );
  return (
    <>
      {sleigh}
      <main className="px-4 py-12">
        {phase === "locked" ? (
          <Notice
            title="Bài đang mở ở nơi khác"
            actions={
              <>
                <Button onClick={() => session.open(true)}>Làm tiếp ở đây</Button>
                {home}
              </>
            }
          >
            <p>Trang này đã ngừng nhận câu trả lời. Các câu đã lưu vẫn còn.</p>
            <p className="font-medium text-destructive">
              Nếu thiết bị kia vẫn đang mở bài, bấm “Làm tiếp ở đây” có thể làm bài bị nộp ngay. Hãy đóng bài
              trên thiết bị kia trước.
            </p>
          </Notice>
        ) : phase === "missing" ? (
          <Notice
            title="Trình duyệt này không có bài đang làm"
            actions={
              <>
                <Link href={`/bai/${code}`} className={buttonVariants()}>
                  Mở trang của bài
                </Link>
                {home}
              </>
            }
          >
            <p>Nếu bạn đang làm dở trên máy khác, nhập mã làm tiếp ở trang chủ. Nếu bạn làm bằng tài khoản, đăng nhập lại rồi mở trang của bài.</p>
          </Notice>
        ) : phase === "error" && !liveAttempt ? (
          <Notice
            title="Chưa mở được bài"
            actions={
              <>
                <Button onClick={() => session.open(false)}>Thử lại</Button>
                {home}
              </>
            }
          >
            <p>{state.error}</p>
          </Notice>
        ) : (
          <p role="status" className="text-center text-muted-foreground">
            {phase === "submitted" ? "Đang mở kết quả…" : "Đang mở bài…"}
          </p>
        )}
      </main>
    </>
  );
}

/** Chiều cao thanh trên thay đổi theo trạng thái lưu và mã làm tiếp, phần đứng yên bên dưới dựa vào đó. */
function trackHeight(header: HTMLElement | null) {
  if (!header) return;
  const observer = new ResizeObserver(() =>
    document.documentElement.style.setProperty("--head", `${header.offsetHeight}px`),
  );
  observer.observe(header);
  return () => observer.disconnect();
}

function Quiz({
  session,
  state,
  exam,
  attempt,
}: {
  session: AttemptSession;
  state: Snapshot;
  exam: Exam;
  attempt: Attempt;
}) {
  const { questions, groups } = attempt;
  const { entries, highlights, phase } = state;
  const { display, questionsPerPage } = exam;
  const pages = useMemo(
    () => splitPages(questions, display, questionsPerPage),
    [questions, display, questionsPerPage],
  );
  const [current, setCurrent] = useState(0);
  const [jump, setJump] = useState<{ index: number } | null>(null);
  const [checking, setChecking] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [codeOpen, setCodeOpen] = useState(attempt.secondsElapsed < 30);

  const pageIndex = pages.findIndex((page) => page.includes(current));
  const page = pages[pageIndex];
  const paper = display === "paper";
  // Đồng hồ có thêm số giờ nên màn hình 360 px không còn chỗ cho số câu.
  const long = (exam.timeLimitMinutes ?? 0) >= 60;
  const single = display === "paged" && page.length === 1;
  const splitGroup = display === "grouped" ? groups.find((g) => g.id === questions[page[0]].groupId) : undefined;
  const practice = exam.mode === "practice";
  const disabled = phase !== "open" || state.submitting || state.locking || state.finished;
  const done = questions.filter((q) => (practice ? isLocked(q) : !missing(q, entries[q.position].answer))).length;

  const onEntry = useCallback(
    (position: number, change: Partial<Entry>) => {
      session.setEntry(position, change);
      setCurrent(position - 1);
    },
    [session],
  );
  const onJump = useCallback((index: number) => {
    setCurrent(index);
    setChecking(false);
    setSheetOpen(false);
    setJump({ index });
  }, []);

  // Cuộn sau khi trang chứa câu đó đã hiện ra.
  useEffect(() => {
    if (!jump) return;
    if (pages.length > 1 && pages.find((p) => p.includes(jump.index))![0] === jump.index) scrollTo(0, 0);
    else document.getElementById(`cau-${jump.index + 1}`)?.scrollIntoView();
  }, [jump, pages]);
  useEffect(() => {
    if (checking) scrollTo(0, 0);
  }, [checking]);

  useEffect(() => {
    paintHighlights(highlights);
    return () => paintHighlights([]);
  }, [highlights, pageIndex, checking]);

  function removeHighlight(event: MouseEvent) {
    if (disabled || !getSelection()?.isCollapsed) return;
    const hit = highlightAt(highlights, event.clientX, event.clientY);
    if (hit) session.setHighlights(highlights.filter((h) => h !== hit));
  }

  const label = (groupId: string) =>
    groupLabel(questions.flatMap((q, i) => (q.groupId === groupId ? [i] : [])));

  const list = page.map((i, n) => {
    const question = questions[i];
    const group =
      !splitGroup && question.groupId && (n === 0 || questions[page[n - 1]].groupId !== question.groupId)
        ? groups.find((g) => g.id === question.groupId)
        : undefined;
    return (
      <div key={question.position} className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {group && <SharedPrompt group={group} label={label(group.id)} paper={paper} />}
        <QuestionCard
          question={question}
          entry={entries[question.position]}
          onEntry={onEntry}
          disabled={disabled}
          paper={paper}
        >
          {practice && (
            <Feedback question={question}>
              <Button
                disabled={disabled || !!missing(question, entries[question.position].answer)}
                onClick={() => session.lockAnswer(question.position)}
              >
                {state.locking ? "Đang chấm…" : "Chốt câu trả lời"}
              </Button>
              <p role="alert" className="font-medium text-destructive">
                {state.lockError}
              </p>
            </Feedback>
          )}
        </QuestionCard>
      </div>
    );
  });
  const seeResult = (
    <Link href={`/bai/${exam.code}/ket-qua`} className={buttonVariants({ className: "px-2.5 max-sm:text-[15px] sm:px-5" })}>
      Xem kết quả
    </Link>
  );

  const sheetProps = { questions, entries, current, onJump };
  const navigator = (
    <>
      {paper ? (
        <div className="paper border px-4 py-4.5">
          <AnswerSheet {...sheetProps} onEntry={onEntry} disabled={disabled} />
        </div>
      ) : (
        <div className="rounded-[18px] border bg-card p-4.5">
          <QuestionList {...sheetProps} practice={practice} />
        </div>
      )}
      <div className="mt-2 flex flex-wrap">
        <Dialog>
          <DialogTrigger render={<Button variant="ghost" className="px-3 text-[15px]" />}>
            Xem quy tắc
          </DialogTrigger>
          <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-auto text-base sm:max-w-160">
            <DialogTitle className="flex min-h-7 items-center">{exam.title}</DialogTitle>
            <Rules exam={exam} />
          </DialogContent>
        </Dialog>
        {highlights.length > 0 && (
          <Button
            variant="ghost"
            className="px-3 text-[15px]"
            disabled={disabled}
            onClick={() => session.setHighlights([])}
          >
            Xóa hết tô sáng
          </Button>
        )}
      </div>
      {canHighlight() && (
        <p className="mt-1 px-3 text-sm text-muted-foreground">
          Bôi đen chữ trong câu hỏi để tô sáng, bấm vào chỗ đã tô để bỏ.
        </p>
      )}
    </>
  );

  return (
    <>
      <header ref={trackHeight} className="sticky top-0 z-30 bg-background">
        <div className="flex min-h-16 items-center justify-end gap-1.5 px-2 py-2.5 max-sm:flex-wrap sm:gap-4 sm:px-5">
          <Link
            href="/"
            aria-label="Về trang chủ, đồng hồ vẫn chạy"
            className={buttonVariants({ variant: "ghost", size: "icon" })}
          >
            <XIcon className="size-6" />
          </Link>
          <p className="hidden min-w-0 flex-1 truncate font-semibold sm:block">{exam.title}</p>
          <Clock startedAt={state.startedAt} endsAt={state.endsAt} />
          {!checking && !single && (
            <Dialog open={sheetOpen} onOpenChange={setSheetOpen}>
              <DialogTrigger
                render={
                  <Button
                    variant="secondary"
                    className={cn("gap-1 px-3.5 max-sm:px-2.5 max-sm:text-[15px]", !splitGroup && "min-[900px]:hidden")}
                  />
                }
              >
                {paper ? "Phiếu" : "Câu"}
                {long && !paper && <span className="min-[390px]:hidden">hỏi</span>}
                <span className={cn(long && "max-[389px]:sr-only")}>
                  {done}/{questions.length}
                </span>
              </DialogTrigger>
              <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-auto pt-14 text-base sm:max-w-120">
                <DialogTitle className="sr-only">{paper ? "Phiếu trả lời" : "Danh sách câu hỏi"}</DialogTitle>
                <div>{navigator}</div>
              </DialogContent>
            </Dialog>
          )}
          {state.finished ? (
            seeResult
          ) : (
            <Button
              className="px-2.5 max-sm:text-[15px] sm:px-5"
              disabled={disabled || checking}
              onClick={() => setChecking(true)}
            >
              {practice ? "Kết thúc" : "Nộp bài"}
            </Button>
          )}
        </div>
        <div
          role="progressbar"
          aria-label="Số câu đã làm"
          aria-valuemin={0}
          aria-valuemax={questions.length}
          aria-valuenow={done}
          className="h-1 bg-secondary"
        >
          <div className="h-1 bg-primary" style={{ width: `${(done / questions.length) * 100}%` }} />
        </div>
        <SaveStatus save={state.save}>
          {attempt.resumeCode && (
            <button
              onClick={() => setCodeOpen(!codeOpen)}
              aria-expanded={codeOpen}
              className="ml-auto min-h-8 flex-none rounded px-1 font-semibold text-ring underline-offset-4 outline-ring hover:underline focus-visible:outline-2"
            >
              Mã làm tiếp
            </button>
          )}
        </SaveStatus>
        {codeOpen && attempt.resumeCode && <ResumeCode code={attempt.resumeCode} onClose={() => setCodeOpen(false)} />}
        {phase === "expired" && (
          <p role="alert" className="border-b bg-notice px-5 py-3 font-semibold">
            Đã hết giờ.{" "}
            {state.save === "offline"
              ? "Đang mất mạng, bài sẽ tự nộp khi có mạng lại."
              : "Đang nộp bài với các câu bạn đã chọn…"}
          </p>
        )}
      </header>

      {checking ? (
        <Check
          exam={exam}
          state={state}
          attempt={attempt}
          onJump={onJump}
          onBack={() => setChecking(false)}
          onSubmit={session.submit}
        />
      ) : (
        <main
          onClick={removeHighlight}
          className={cn(
            "mx-auto grid max-w-310 grid-cols-[minmax(0,1fr)] items-start gap-5 px-4 pt-4 pb-24 sm:px-5 sm:pt-6",
            splitGroup
              ? "min-[900px]:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]"
              : !paper
                ? "min-[900px]:grid-cols-[minmax(0,1fr)_300px]"
                : sheetRows(questions.filter((q) => q.type === "multiple_choice").length) > 20
                  ? "min-[900px]:grid-cols-[minmax(0,1fr)_428px]"
                  : "min-[900px]:grid-cols-[minmax(0,1fr)_260px]",
          )}
        >
          {splitGroup && (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 min-[900px]:sticky min-[900px]:top-[calc(var(--head)+1rem)] min-[900px]:max-h-[calc(100vh-var(--head)-2rem)] min-[900px]:overflow-auto">
              {pageIndex === 0 && <Rules exam={exam} />}
              <SharedPrompt group={splitGroup} label={label(splitGroup.id)} />
            </div>
          )}
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
            {pageIndex === 0 && !splitGroup && <Rules exam={exam} />}
            {paper ? (
              <div className="paper grid grid-cols-[minmax(0,1fr)] gap-6 border px-4.5 pt-7 pb-10 font-paper text-[17px]/[1.55] shadow-lg sm:px-14 sm:pt-13 sm:pb-16">
                <div className="border-b pb-5 text-center">
                  <p className="flex justify-between gap-4 text-left">
                    <b>QUEZTZONE</b>
                    <span>Đề có {questions.length} câu</span>
                  </p>
                  <h1 className="mt-4 text-2xl font-bold">{exam.title}</h1>
                  {exam.timeLimitMinutes && (
                    <p className="italic">Thời gian làm bài: {exam.timeLimitMinutes} phút</p>
                  )}
                  <p className="mt-4 text-left">
                    Họ và tên: <b>{attempt.learnerName}</b>
                  </p>
                </div>
                {list}
              </div>
            ) : (
              list
            )}
            {pages.length > 1 ? (
              <nav aria-label="Chuyển trang" className="flex justify-between gap-3">
                <Button
                  variant="secondary"
                  disabled={pageIndex === 0}
                  onClick={() => onJump(pages[pageIndex - 1][0])}
                >
                  {single ? "Câu trước" : "Trang trước"}
                </Button>
                {pageIndex < pages.length - 1 ? (
                  <Button onClick={() => onJump(pages[pageIndex + 1][0])}>
                    {single ? "Câu tiếp" : "Trang tiếp"}
                  </Button>
                ) : state.finished ? (
                  seeResult
                ) : (
                  <Button disabled={disabled} onClick={() => setChecking(true)}>
                    Kiểm tra và nộp
                  </Button>
                )}
              </nav>
            ) : (
              <Button disabled={disabled} onClick={() => setChecking(true)} className="justify-self-end">
                Kiểm tra và nộp
              </Button>
            )}
          </div>
          {!splitGroup && (
            <aside
              className={cn(
                "min-[900px]:sticky min-[900px]:top-[calc(var(--head)+1rem)] min-[900px]:max-h-[calc(100vh-var(--head)-2rem)] min-[900px]:overflow-auto",
                !single && "max-[899px]:hidden",
              )}
            >
              {navigator}
            </aside>
          )}
          <Pen
            disabled={disabled}
            onAdd={(added) => session.setHighlights(addHighlight(highlights, added))}
          />
        </main>
      )}

      <Dialog open={state.warned}>
        <DialogContent showCloseButton={false} className="p-5.5 text-base sm:max-w-120">
          <DialogTitle className="text-xl font-bold">Bài này đang mở ở nơi khác</DialogTitle>
          <DialogDescription className="text-base text-foreground">
            Bạn làm tiếp được ở đây, còn thiết bị kia đã ngừng nhận câu trả lời. Đây là lần nhắc duy nhất: nếu bài
            lại được mở trên hai thiết bị cùng lúc, bài sẽ bị nộp ngay.
          </DialogDescription>
          <Button onClick={session.dismissWarning}>Tôi hiểu, làm tiếp</Button>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Clock({ startedAt, endsAt }: { startedAt: number; endsAt: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  const left = endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));
  const cell = (name: string, value: string, urgent = false) => (
    <div className={cn("flex items-baseline justify-between gap-1 sm:block", urgent && "text-destructive")}>
      <span className={cn("text-[13px] leading-tight whitespace-nowrap sm:block", !urgent && "text-muted-foreground")}>
        {name}
      </span>
      <b className="block text-base leading-tight sm:text-[19px]">{value}</b>
    </div>
  );
  return (
    // Trên điện thoại hai dòng xếp chồng, vì bài trên 1 giờ thì hai cột đẩy nút nộp bài ra ngoài màn hình.
    <div role="timer" className="ml-auto text-right tabular-nums sm:flex sm:gap-5">
      {cell("Đã làm", clock((now - startedAt) / 1000))}
      {left !== null && cell("Còn lại", clock(left), left <= 60)}
      {left === 60 && (
        <span role="alert" className="sr-only">
          Còn 1 phút
        </span>
      )}
    </div>
  );
}

const saveTexts = {
  saved: "Đã lưu",
  local: "Đã lưu trên máy này, đang gửi lên Queztzone",
  offline: "Mất mạng. Bài vẫn được lưu trên máy này và tự gửi khi có mạng.",
  failed: "Chưa gửi được lên Queztzone. Bài vẫn được lưu trên máy này và sẽ tự gửi lại.",
};

function SaveStatus({ save, children }: { save: Snapshot["save"]; children: React.ReactNode }) {
  const bad = save === "offline" || save === "failed";
  const Icon = bad ? CloudAlertIcon : save === "saved" ? CloudCheckIcon : CloudUploadIcon;
  return (
    <div
      className={cn(
        "flex min-h-9 items-center gap-2 border-b px-3 text-sm sm:px-5",
        bad ? "bg-destructive-muted" : "text-muted-foreground",
      )}
    >
      <Icon aria-hidden className="size-4 flex-none" />
      <span role="status">{saveTexts[save]}</span>
      {children}
    </div>
  );
}

function Check({
  exam,
  state,
  attempt,
  onJump,
  onBack,
  onSubmit,
}: {
  exam: Exam;
  state: Snapshot;
  attempt: Attempt;
  onJump: (index: number) => void;
  onBack: () => void;
  onSubmit: () => void;
}) {
  const { entries, save, submitting, phase } = state;
  const practice = exam.mode === "practice";
  const todo = attempt.questions.flatMap((question, index) => {
    if (isLocked(question)) return [];
    const { position } = question;
    const entry = entries[position];
    const reasons = [missing(question, entry.answer) || (practice && "Chưa chốt"), entry.marked && "Đã đánh dấu"].filter(Boolean);
    return reasons.length ? [{ position, index, reason: reasons.join(", ") }] : [];
  });
  const blank = attempt.questions.filter((q) => missing(q, entries[q.position].answer)).length;
  const maxPenalty = Math.max(0, ...attempt.questions.map((q) => q.penalty));
  return (
    <main className="mx-auto max-w-160 px-4 py-6">
      <h1 className="mb-1.5 text-[28px] font-bold text-balance">
        {blank ? `Còn ${blank} câu chưa làm xong` : "Bạn đã trả lời hết các câu"}
      </h1>
      <p className="mb-5 text-muted-foreground">
        Sau khi nộp, bạn không sửa được câu trả lời.
        {practice && " Câu đã trả lời mà chưa chốt vẫn được chấm, câu bỏ trống vẫn luyện lại được."}
        {exam.penalizeWrong &&
          maxPenalty > 0 &&
          ` Câu trắc nghiệm sai bị trừ tối đa ${points(maxPenalty)} điểm, câu bỏ trống không bị trừ.`}
      </p>
      {todo.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 text-[17px] font-semibold">Nên xem lại trước khi nộp</h2>
          <div className="grid gap-2">
            {todo.map(({ position, index, reason }) => (
              <button
                key={position}
                onClick={() => onJump(index)}
                className="flex min-h-14 items-center justify-between gap-4 rounded-[14px] border bg-card px-4 text-left outline-ring hover:border-input focus-visible:outline-2"
              >
                <b>Câu {position}</b>
                <span className="text-muted-foreground">{reason}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {(save === "offline" || save === "failed") && (
        <p role="status" className="mb-5 rounded-lg bg-destructive-muted px-4 py-3">
          <b>{save === "offline" ? "Đang mất mạng nên chưa nộp được." : "Queztzone chưa nhận được bài."}</b> Bài
          vẫn được lưu trên máy này. Câu trả lời chưa gửi trước khi hết giờ sẽ không được tính.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={onBack} disabled={submitting}>
          Làm tiếp
        </Button>
        <Button onClick={onSubmit} disabled={submitting || phase !== "open" || save === "offline"}>
          {submitting ? "Đang nộp…" : "Nộp bài"}
        </Button>
      </div>
    </main>
  );
}

/** Nút "Tô sáng" hiện khi có chữ trong đề đang được bôi đen. */
function Pen({ disabled, onAdd }: { disabled: boolean; onAdd: (highlight: Highlight) => void }) {
  const [visible, setVisible] = useState(false);
  const selected = useRef<Highlight | null>(null);

  useEffect(() => {
    if (!canHighlight()) return;
    let timer: ReturnType<typeof setTimeout>;
    const onSelect = () => {
      clearTimeout(timer);
      const next = readSelection();
      if (next) {
        selected.current = next;
        setVisible(true);
        return;
      }
      // Đợi một chút rồi mới ẩn, vì bấm vào nút trên điện thoại làm mất vùng đang chọn.
      timer = setTimeout(() => setVisible(false), 400);
    };
    document.addEventListener("selectionchange", onSelect);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", onSelect);
    };
  }, []);

  if (!visible || disabled) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center">
      <Button
        className="pointer-events-auto shadow-xl"
        onClick={(event) => {
          event.stopPropagation();
          if (selected.current) onAdd(selected.current);
          getSelection()?.removeAllRanges();
          setVisible(false);
        }}
      >
        <HighlighterIcon aria-hidden />
        Tô sáng
      </Button>
    </div>
  );
}
