import { ScrollTextIcon } from "lucide-react";
import { Content } from "@/components/content";
import type { Exam } from "@/lib/api";
import { dateTime, points } from "@/lib/format";

export function examRules(exam: Exam) {
  const rules = [
    exam.hasMultipleAnswers
      ? "Câu có dòng “Chọn tất cả đáp án đúng” chỉ được điểm khi chọn đúng và đủ. Các câu khác có một đáp án đúng."
      : "Mỗi câu có một đáp án đúng.",
    exam.totalPoints === null
      ? "Điểm của bài là tổng điểm các câu."
      : `Điểm của bài tính theo thang ${points(exam.totalPoints)}.`,
  ];
  if (exam.penalizeWrong) {
    rules.push(
      (exam.penaltyRate === null
        ? "Câu sai bị trừ điểm: lấy điểm của câu chia cho số đáp án. Ví dụ câu 1 điểm có 4 đáp án thì trừ 0,25 điểm."
        : `Câu sai bị trừ ${points(exam.penaltyRate * 100)}% số điểm của câu.`) +
        " Câu bỏ trống không bị trừ. Tổng điểm có thể âm.",
    );
  } else rules.push("Câu sai không bị trừ điểm.");
  if (exam.timeLimitMinutes)
    rules.push(
      `Bạn có ${exam.timeLimitMinutes} phút. Đồng hồ vẫn chạy khi bạn rời trang, hết giờ thì bài tự nộp.`,
    );
  if (exam.closesAt)
    rules.push(`Đề đóng lúc ${dateTime(exam.closesAt)}. Bài đang làm lúc đó sẽ tự nộp.`);
  rules.push(
    "Chỉ làm trên một thiết bị. Mở bài ở thiết bị thứ hai thì được nhắc một lần, lần sau bài bị nộp ngay.",
    "Bạn đổi được đáp án cho đến khi nộp bài.",
    exam.showScore === "after_submit" ? "Có điểm ngay sau khi nộp." : "Điểm được công bố sau khi đề đóng.",
    {
      after_submit: "Xem được đáp án và lời giải ngay sau khi nộp.",
      after_close: "Xem được đáp án và lời giải sau khi đề đóng.",
      never: "Đáp án của đề này không được công bố.",
    }[exam.showAnswers],
  );
  return rules;
}

/** Hiện trước khi tính giờ và ở đầu bài. */
export function Rules({ exam }: { exam: Exam }) {
  return (
    <details open className="group rounded-[18px] border-2 border-notice-border bg-notice p-4.5 sm:p-5.5">
      <summary className="flex cursor-pointer items-center gap-3 rounded-lg text-xl font-bold outline-ring focus-visible:outline-2">
        <ScrollTextIcon aria-hidden className="size-6" />
        Quy tắc làm bài
        <span className="ml-auto text-sm font-medium group-open:hidden">Xem</span>
        <span className="ml-auto hidden text-sm font-medium group-open:inline">Thu gọn</span>
      </summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5">
        {examRules(exam).map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
      {exam.rules && (
        <div className="mt-4 border-t border-notice-border/50 pt-4">
          <h3 className="mb-1.5 font-semibold">Quy chế của giáo viên</h3>
          <Content text={exam.rules} />
        </div>
      )}
    </details>
  );
}
