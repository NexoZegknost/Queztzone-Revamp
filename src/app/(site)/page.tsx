import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { CodeForm } from "@/components/code-form";
import { StudyReminder } from "@/components/study/reminder";
import { Unfinished } from "@/components/unfinished";
import { buttonVariants } from "@/components/ui/button";
import type { ExamSummary } from "@/lib/api";
import { BACKEND_URL } from "@/lib/backend";
import { dateTime, modeNames } from "@/lib/format";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <>
      <Unfinished />
      <StudyReminder />
      <h1 className="mb-3 text-[17px] font-semibold">Vào bài kiểm tra</h1>
      <section className="mb-9 flex flex-wrap gap-6 rounded-[18px] border bg-card p-4.5 sm:p-5.5">
        <div className="flex-[1_1_17rem]">
          <CodeForm
            label="Nhập mã bài"
            hint="Dùng mã bài hoặc mã lớp giáo viên gửi, hoặc mã làm tiếp nếu bạn đang làm dở trên máy khác."
          />
          <p className="text-sm text-muted-foreground">Có mã QR? Quét bằng camera của điện thoại để vào thẳng bài.</p>
        </div>
        <Illustration />
      </section>
      <h2 className="mb-3 text-[17px] font-semibold">Đề công khai</h2>
      <Suspense fallback={<p className="loading text-muted-foreground">Đang tải danh sách đề…</p>}>
        <PublicExams searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function PublicExams({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";
  let exams: ExamSummary[];
  try {
    const response = await fetch(`${BACKEND_URL}/api/exams?q=${encodeURIComponent(query)}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    ({ exams } = await response.json());
  } catch (error) {
    unstable_rethrow(error); // lỗi nội bộ của Next khi dựng sẵn trang, không phải lỗi backend
    console.error("public exams:", error);
    return <p role="alert">Không tải được danh sách đề. Tải lại trang sau ít phút.</p>;
  }

  return (
    <>
      {query && (
        <p className="mb-4">
          Kết quả tìm “{query}”.{" "}
          <Link href="/" className="font-semibold text-ring underline underline-offset-4">
            Xem tất cả đề
          </Link>
        </p>
      )}
      {!exams.length && (
        <p className="text-muted-foreground">
          {query
            ? "Không tìm thấy đề nào. Đề không công khai thì vào bằng link hoặc mã."
            : "Chưa có đề công khai nào."}
        </p>
      )}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(280px,100%),1fr))] gap-4">
        {exams.map((exam) => (
          <article key={exam.code} className="flex flex-col items-start rounded-[18px] border bg-card p-5.5">
            <h3 className="text-lg font-bold">{exam.title}</h3>
            <p className="mt-1 text-muted-foreground">
              {exam.mode !== "exam" && <b className="font-semibold">{modeNames[exam.mode]}. </b>}
              {exam.questionCount} câu
              {exam.timeLimitMinutes && `, ${exam.timeLimitMinutes} phút`}. {exam.owner}
            </p>
            <p className="mb-4.5 text-sm text-muted-foreground">{conditions(exam)}</p>
            <Link
              href={`/bai/${exam.code}`}
              aria-label={`Vào bài ${exam.title}`}
              className={buttonVariants({ variant: "secondary", className: "mt-auto" })}
            >
              Vào bài
            </Link>
          </article>
        ))}
      </div>
    </>
  );
}

function conditions({ opensAt, closesAt, needsSafekey, needsJoinkey, needsSignIn }: ExamSummary) {
  return [
    opensAt && new Date(opensAt) > new Date() && `Mở lúc ${dateTime(opensAt)}.`,
    closesAt && `Đóng lúc ${dateTime(closesAt)}.`,
    needsSafekey && "Cần mã khóa.",
    needsJoinkey && "Cần mã làm bài.",
    needsSignIn && "Cần đăng nhập.",
  ]
    .filter(Boolean)
    .join(" ");
}

function Illustration() {
  const line = (width: string) => <i className="h-2.25 rounded-full bg-[#c9d6ea]" style={{ width }} />;
  return (
    <div aria-hidden className="relative h-52 flex-[1_1_18rem] overflow-hidden rounded-[14px] bg-[#cfe0ff] max-sm:hidden">
      <div className="absolute -top-10 -right-8 size-38 rounded-full bg-[#6fa0ff]" />
      <div className="absolute -bottom-15 -left-10 size-42 rounded-full bg-[#ffd27a]" />
      <div className="absolute inset-x-[14%] top-8 flex -rotate-5 flex-col gap-3 rounded-[18px] bg-white p-5 shadow-[0_10px_0_#a9c5f7]">
        <i className="h-3 w-[70%] rounded-full bg-[#10203c]" />
        {["55%", "68%", "42%"].map((width, i) => (
          <div
            key={width}
            className="flex items-center gap-3 rounded-lg bg-[#eef3fc] px-3 py-2.25 nth-3:bg-[#bdf0da]"
          >
            <i className={`size-5 rounded-md ${i === 1 ? "bg-[#0b7a58]" : "bg-[#c9d6ea]"}`} />
            {line(width)}
          </div>
        ))}
      </div>
    </div>
  );
}
