"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useEffectEvent, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Content } from "@/components/content";
import { Notice } from "@/components/notice";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApi } from "@/hooks/use-api";
import { api, errorCode, errorText, type Exam, examPath, type Me } from "@/lib/api";
import { dateTime, duration, modeNames } from "@/lib/format";
import { forgetAttempt, rememberUnfinished } from "@/lib/storage";
import { TYPE } from "@/lib/answer";
import { Rules } from "./rules";

type Fields = "name" | "safekey" | "joinkey";
const errorField: Record<string, Fields> = {
  invalid_name: "name",
  wrong_safekey: "safekey",
  wrong_joinkey: "joinkey",
  joinkey_used: "joinkey",
};

export function Intro({ params, searchParams }: Pick<PageProps<"/bai/[code]">, "params" | "searchParams">) {
  const { code } = use(params);
  const { joinkey } = use(searchParams);
  const { data: exam, error, reload } = useApi<Exam>(examPath(code));

  if (error && errorCode(error) === "not_found")
    return (
      <Notice
        title="Không mở được bài này"
        actions={
          <Link href="/" className={buttonVariants()}>
            Về trang chủ
          </Link>
        }
      >
        <p>Link sai, đã cũ hoặc bài chưa mở cho học sinh. Kiểm tra lại link hoặc mã giáo viên đã gửi.</p>
      </Notice>
    );
  if (error)
    return (
      <Notice title="Chưa tải được bài" actions={<Button onClick={reload}>Thử lại</Button>}>
        <p>{errorText(error)}</p>
      </Notice>
    );
  if (!exam) return <p className="loading text-muted-foreground">Đang tải bài…</p>;
  return <Start exam={exam} joinkey={typeof joinkey === "string" ? joinkey : ""} reload={reload} />;
}

function Start({ exam, joinkey, reload }: { exam: Exam; joinkey: string; reload: () => void }) {
  const router = useRouter();
  const [entry, setEntry] = useState({ name: "", safekey: "", joinkey });
  const [errors, setErrors] = useState<Partial<Record<Fields | "form", string>>>({});
  const [step, setStep] = useState<"info" | "rules">("info");
  const [fresh, setFresh] = useState(false);
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (step === "rules") {
      scrollTo(0, 0);
      heading.current?.focus();
    }
  }, [step]);

  // Chờ giáo viên mở phòng thì trang tự hỏi lại.
  const waiting = exam.live && !exam.roomOpen && exam.state === "open" && !exam.attempt;
  const check = useEffectEvent(reload);
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(check, 5000);
    return () => clearInterval(timer);
  }, [waiting]);

  const attempt = exam.attempt;
  const running = attempt && !attempt.submitted ? attempt : null;
  const signedIn = exam.attemptsUsed !== null;
  const signInUrl = `/login?next=${encodeURIComponent(`/bai/${exam.code}${joinkey && `?joinkey=${encodeURIComponent(joinkey)}`}`)}`;

  function next(event: FormEvent) {
    event.preventDefault();
    const found: typeof errors = {};
    if (!signedIn && !entry.name.trim()) found.name = "Nhập họ và tên để làm bài.";
    if (exam.needsSafekey && !entry.safekey.trim()) found.safekey = "Nhập mã khóa của đề.";
    if (exam.needsJoinkey && !entry.joinkey.trim()) found.joinkey = "Nhập mã làm bài.";
    setErrors(found);
    if (!Object.keys(found).length) setStep("rules");
  }

  async function start() {
    setBusy(true);
    setErrors({});
    try {
      await api(`${examPath(exam.code)}/attempts`, {
        method: "POST",
        body: {
          name: entry.name.trim(),
          ...(exam.needsSafekey && { safekey: entry.safekey.trim() }),
          ...(exam.needsJoinkey && { joinkey: entry.joinkey.trim() }),
        },
      });
      forgetAttempt(exam.code); // bản nháp của lượt trước, nếu có
      rememberUnfinished(exam.code);
      // Trang này được giữ lại khi chuyển trang, nên xóa tên để người sau tự nhập.
      setEntry({ name: "", safekey: "", joinkey: "" });
      setStep("info");
      setFresh(false);
      router.push(`/bai/${exam.code}/${exam.live ? "truc-tiep" : "lam-bai"}`);
    } catch (error) {
      const field = errorField[errorCode(error)];
      setErrors({ [field ?? "form"]: errorText(error) });
      if (field) setStep("info");
      if (["not_open", "closed", "sign_in_required", "attempts_used", "invalid_name", "no_room"].includes(errorCode(error))) reload();
    }
    setBusy(false);
  }

  const field = (key: Fields, label: string, hint?: string) => (
    <div className="mb-4">
      <label htmlFor={key} className="mb-1.5 block font-semibold">
        {label}
      </label>
      <Input
        id={key}
        autoComplete={key === "name" ? "name" : "off"}
        autoCapitalize={key === "name" ? "words" : "characters"}
        spellCheck={false}
        maxLength={100}
        required
        aria-invalid={!!errors[key]}
        aria-describedby={`${key}-loi ${key}-goi-y`}
        value={entry[key]}
        onChange={(e) => setEntry({ ...entry, [key]: e.target.value })}
      />
      <p id={`${key}-loi`} role="alert" className="mt-1.5 font-medium text-destructive">
        {errors[key]}
      </p>
      <p id={`${key}-goi-y`} className="text-sm text-muted-foreground">
        {hint}
      </p>
    </div>
  );

  if (step === "rules")
    return (
      <div className="mx-auto max-w-160">
        <h1 ref={heading} tabIndex={-1} className="mb-1 text-[28px] font-bold text-balance outline-none">
          Đọc quy tắc trước khi bắt đầu
        </h1>
        <p className="mb-5 text-muted-foreground">
          {exam.title}
        </p>
        <Rules exam={exam} />
        <ShortTime exam={exam} />
        <p className="mt-4">
          {exam.live ? (
            "Vào phòng rồi chờ giáo viên bắt đầu. Câu hỏi hiện ra cùng lúc trên máy của mọi người."
          ) : (
            <>
              <b className="font-semibold">Đồng hồ chưa chạy.</b> Thời gian bắt đầu tính khi bạn bấm “Bắt đầu làm bài”.
            </>
          )}
        </p>
        <p role="alert" className="mt-2 font-medium text-destructive">
          {errors.form}
        </p>
        <div className="mt-2 flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => setStep("info")}>
            Quay lại
          </Button>
          <Button onClick={start} disabled={busy} className="flex-1">
            {busy ? "Đang mở bài…" : exam.live ? "Vào phòng" : "Bắt đầu làm bài"}
          </Button>
        </div>
      </div>
    );

  return (
    <div className="mx-auto max-w-160">
      <h1 className="mb-1 text-[28px] font-bold text-balance">{exam.title}</h1>
      <p className="mb-5 text-muted-foreground">
        {exam.mode !== "exam" && <b className="font-semibold text-foreground">{modeNames[exam.mode]}. </b>}
        {exam.questionCount} câu{exam.questionTypes.length === 1 && ` ${TYPE[exam.questionTypes[0]].toLowerCase()}`},{" "}
        {exam.questionSeconds
          ? `${exam.questionSeconds} giây mỗi câu`
          : exam.timeLimitMinutes
            ? `${exam.timeLimitMinutes} phút`
            : "không giới hạn thời gian"}
        <br />
        Mã bài: <span className="font-medium whitespace-nowrap">{exam.code}</span>
      </p>
      <Info exam={exam} />
      {running && (
        <section className="mb-5 rounded-[18px] border bg-card p-4.5 sm:p-5.5">
          <h2 className="text-xl font-bold">Bạn đang làm dở bài này</h2>
          <p className="mt-1 mb-4 text-muted-foreground">
            {running.learnerName}, đã trả lời {running.answered}/{running.questionCount} câu
            {running.secondsLeft !== null && `, còn ${duration(running.secondsLeft)}`}.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href={`/bai/${exam.code}/lam-bai`} className={buttonVariants()}>
              Làm tiếp
            </Link>
            {running.guest && !fresh && (
              <Button variant="secondary" onClick={() => setFresh(true)}>
                Bắt đầu lượt mới
              </Button>
            )}
          </div>
          {fresh && (
            <p className="mt-4">
              Lượt đang dở chỉ mở lại được bằng mã làm tiếp của nó. Ghi lại mã trước khi bắt đầu lượt mới.
            </p>
          )}
        </section>
      )}
      {attempt?.submitted && (
        <p className="mb-5">
          {attempt.guest ? `Trình duyệt này có một bài đã nộp của ${attempt.learnerName}.` : "Bạn đã nộp bài này."}{" "}
          <Link
            href={`/bai/${exam.code}/ket-qua`}
            className="font-semibold text-ring underline underline-offset-4"
          >
            Xem kết quả
          </Link>
        </p>
      )}
      {(!running || fresh) &&
        (blocked(exam, signInUrl) ?? (
          <form onSubmit={next} noValidate className="rounded-[18px] border bg-card p-4.5 sm:p-5.5">
            <h2 className="mb-3.5 text-xl font-bold">
              {signedIn ? <AccountName /> : "Ghi danh để làm bài"}
            </h2>
            {!signedIn && field("name", "Họ và tên")}
            {exam.needsSafekey && field("safekey", "Mã khóa của đề", "Mã chung giáo viên gửi cho cả lớp.")}
            {exam.needsJoinkey && field("joinkey", "Mã làm bài", "Mỗi mã chỉ dùng cho một lần làm bài.")}
            <ShortTime exam={exam} />
            <Button type="submit" className="mt-2 w-full">
              Tiếp tục
            </Button>
            {!signedIn && (
              <p className="mt-4 text-center text-muted-foreground">
                Có tài khoản?{" "}
                <Link href={signInUrl} className="font-semibold text-ring underline underline-offset-4">
                  Đăng nhập
                </Link>
              </p>
            )}
          </form>
        ))}
    </div>
  );
}

function AccountName() {
  const { data: me } = useApi<Me>("/me");
  return <>Làm bài với tên {me?.name ?? "…"}</>;
}

function blocked(exam: Exam, signInUrl: string): ReactNode {
  const card = (title: string, text: string, action?: ReactNode) => (
    <div className="rounded-[18px] border bg-card p-4.5 sm:p-5.5">
      <h2 className="text-xl font-bold">{title}</h2>
      <p className="mt-1 text-muted-foreground">{text}</p>
      {action}
    </div>
  );
  if (exam.state === "not_open")
    return card("Đề chưa mở", `Bạn có thể bắt đầu làm bài từ ${dateTime(exam.opensAt!)}.`);
  if (exam.state === "closed")
    return card(
      "Đề đã đóng",
      exam.closesAt ? `Đề ngừng nhận bài làm từ ${dateTime(exam.closesAt)}.` : "Đề không nhận bài làm nữa.",
    );
  if (exam.needsSignIn && exam.attemptsUsed === null)
    return card(
      "Đề này cần đăng nhập",
      exam.mode === "arena"
        ? "Mỗi người chỉ thi đấu trường một lần, nên cần tài khoản."
        : exam.maxAttempts
        ? "Đề giới hạn số lần làm, nên cần tài khoản để đếm số lần."
        : "Đề này chỉ dành cho người có tài khoản.",
      <Link href={signInUrl} className={buttonVariants({ className: "mt-4" })}>
        Đăng nhập
      </Link>,
    );
  if (exam.maxAttempts && exam.attemptsUsed !== null && exam.attemptsUsed >= exam.maxAttempts)
    return card(
      "Đã hết số lần làm",
      `Bạn đã làm đủ ${exam.maxAttempts} lần cho đề này.`,
      <Link href="/bai-da-lam" className={buttonVariants({ className: "mt-4" })}>
        Xem bài đã làm
      </Link>,
    );
  if (exam.live && !exam.roomOpen)
    return card("Chờ giáo viên mở phòng", "Cả lớp thi bài này cùng một lúc. Giữ trang này mở, ô vào phòng sẽ tự hiện ra.");
  return null;
}

function ShortTime({ exam }: { exam: Exam }) {
  const [now] = useState(() => Date.now());
  if (!exam.closesAt || !exam.timeLimitMinutes) return null;
  const left = Math.floor((Date.parse(exam.closesAt) - now) / 60_000);
  if (left < 0 || left >= exam.timeLimitMinutes) return null;
  return (
    <p className="mt-4 rounded-lg bg-accent px-4 py-3 font-medium">
      Đề đóng sau {left} phút nữa, nên bạn có {left} phút để làm thay vì {exam.timeLimitMinutes} phút.
    </p>
  );
}

export function Info({ exam }: { exam: Exam }) {
  const rows: { key: Exam["infoFields"][number]; label: string; value: string }[] = [
    { key: "owner", label: "Người tạo", value: exam.owner },
    { key: "opens_at", label: "Giờ mở", value: exam.opensAt ? dateTime(exam.opensAt) : "Đang mở" },
    { key: "closes_at", label: "Giờ đóng", value: exam.closesAt ? dateTime(exam.closesAt) : "Không thời hạn" },
    {
      key: "max_attempts",
      label: "Số lần làm",
      value: !exam.maxAttempts
        ? "Không giới hạn"
        : exam.attemptsUsed === null
          ? `Tối đa ${exam.maxAttempts} lần`
          : `Còn ${Math.max(0, exam.maxAttempts - exam.attemptsUsed)} trên ${exam.maxAttempts} lần làm`,
    },
    {
      key: "time_limit",
      label: "Thời gian làm bài",
      value: exam.questionSeconds
        ? `${exam.questionSeconds} giây mỗi câu`
        : exam.timeLimitMinutes
          ? `${exam.timeLimitMinutes} phút`
          : "Không giới hạn",
    },
  ];
  const shown = rows.filter(({ key }) => exam.infoFields.includes(key));
  const showRules = exam.infoFields.includes("rules") && exam.rules;
  if (!shown.length && !showRules && !exam.description) return null;
  return (
    <section
      aria-label="Thông tin bài"
      className="mb-5 space-y-4 rounded-[18px] border bg-card p-4.5 sm:p-5.5"
    >
      {shown.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
          {shown.map(({ key, label, value }) => (
            <div key={key}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {showRules && (
        <div>
          <h2 className="text-sm text-muted-foreground">Quy chế</h2>
          <Content text={exam.rules} />
        </div>
      )}
      {exam.description && <Content text={exam.description} />}
    </section>
  );
}
