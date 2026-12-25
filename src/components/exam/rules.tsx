import { ScrollTextIcon } from "lucide-react";
import { Content } from "@/components/content";
import type { Exam, QuestionType } from "@/lib/api";
import { dateTime, points } from "@/lib/format";

/** Cách tính điểm, dùng cho cả đề in ra giấy. */
export function scoringRules(
  exam: Pick<
    Exam,
    "questionTypes" | "hasMultipleAnswers" | "trueFalseScale" | "totalPoints" | "penalizeWrong" | "penaltyRate"
  >,
) {
  const has = (type: QuestionType) => exam.questionTypes.includes(type);
  const mixed = exam.questionTypes.length > 1;
  const rules = [
    has("multiple_choice") &&
      (exam.hasMultipleAnswers
        ? `Câu có dòng “Chọn tất cả đáp án đúng” chỉ được điểm khi chọn đúng và đủ. Các câu ${mixed ? "trắc nghiệm " : ""}khác có một đáp án đúng.`
        : `Mỗi câu ${mixed ? "trắc nghiệm " : ""}có một đáp án đúng.`),
    has("true_false") &&
      (exam.trueFalseScale === "thpt_2025"
        ? "Câu đúng sai có 4 ý tính theo đề THPT 2025: đúng 1, 2, 3, 4 ý được 10%, 25%, 50%, 100% số điểm của câu. Câu có số ý khác thì chia đều điểm cho các ý."
        : "Câu đúng sai: mỗi ý đúng được một phần điểm bằng nhau.") + " Ý bỏ trống không có điểm.",
    has("numeric") &&
      "Câu trả lời ngắn: ghi một số, dùng dấu phẩy hoặc dấu chấm đều được. Câu có yêu cầu làm tròn thì phải ghi đủ số chữ số.",
    has("fill_blank") &&
      "Câu điền chỗ trống: mỗi ô đúng được một phần điểm bằng nhau. Phải viết đúng dấu, thừa khoảng trắng thì không sao.",
    has("matching") && "Câu nối cặp: mỗi cặp đúng được một phần điểm bằng nhau. Có thể có vế bên phải không dùng tới.",
    has("ordering") && "Câu sắp xếp: mỗi mục nằm đúng vị trí được một phần điểm bằng nhau.",
    has("essay") && "Câu tự luận do giáo viên chấm. Bỏ trống thì được 0 điểm.",
    exam.totalPoints === null
      ? "Điểm của bài là tổng điểm các câu."
      : `Điểm của bài tính theo thang ${points(exam.totalPoints)}.`,
  ].filter((rule) => rule !== false);
  if (exam.penalizeWrong && has("multiple_choice")) {
    const wrong = mixed ? "Câu trắc nghiệm sai" : "Câu sai";
    rules.push(
      (exam.penaltyRate === null
        ? `${wrong} bị trừ điểm: lấy điểm của câu chia cho số đáp án. Ví dụ câu 1 điểm có 4 đáp án thì trừ 0,25 điểm.`
        : `${wrong} bị trừ ${points(exam.penaltyRate * 100)}% số điểm của câu.`) +
        ` Câu bỏ trống${mixed ? " và các dạng câu khác" : ""} không bị trừ. Tổng điểm có thể âm.`,
    );
  } else rules.push("Câu sai không bị trừ điểm.");
  return rules;
}

export function examRules(exam: Exam) {
  const rules = scoringRules(exam);
  if (exam.live)
    rules.push(
      `Cả lớp cùng thi một câu vào một lúc, mỗi câu ${exam.questionSeconds} giây. Hết giờ thì câu trả lời đang chọn được chốt.`,
      "Trả lời càng nhanh càng nhiều điểm: đúng ngay được trọn điểm của câu, đúng ở giây cuối được một nửa.",
      "Đáp án và bảng xếp hạng hiện ra sau mỗi câu. Câu đã chốt không đổi được, và mỗi người chỉ thi một lần.",
      "Vào phòng muộn thì các câu đã qua không có điểm.",
      "Họ tên và điểm của bạn hiện trên bảng xếp hạng cho cả phòng.",
    );
  else if (exam.mode === "arena")
    rules.push(
      `Mỗi câu có ${exam.questionSeconds} giây. Hết giờ thì câu trả lời đang chọn được chốt, và đồng hồ vẫn chạy khi bạn rời trang.`,
      "Trả lời càng nhanh càng nhiều điểm: đúng ngay được trọn điểm của câu, đúng ở giây cuối được một nửa.",
      "Chốt câu nào thì biết ngay đáp án của câu đó. Không quay lại câu đã qua và không làm lại bài.",
      "Họ tên, điểm và thời gian của bạn hiện trên bảng xếp hạng cho những người đã làm xong.",
    );
  if (exam.mode === "practice")
    rules.push(
      "Chốt câu nào thì biết ngay đúng sai và lời giải của câu đó, sau đó không đổi được câu trả lời nữa.",
      "Làm xong, bạn luyện lại được riêng các câu chưa đúng.",
    );
  if (exam.timeLimitMinutes)
    rules.push(
      `Bạn có ${exam.timeLimitMinutes} phút. Đồng hồ vẫn chạy khi bạn rời trang, hết giờ thì bài tự nộp.`,
    );
  if (exam.closesAt)
    rules.push(`Đề đóng lúc ${dateTime(exam.closesAt)}. Bài đang làm lúc đó sẽ tự nộp.`);
  if (!exam.live) rules.push("Chỉ làm trên một thiết bị. Mở bài ở thiết bị thứ hai thì được nhắc một lần, lần sau bài bị nộp ngay.");
  if (exam.mode === "exam")
    rules.push(
      "Bạn đổi được câu trả lời cho đến khi nộp bài.",
      exam.showScore === "after_submit"
        ? exam.questionTypes.includes("essay")
          ? "Có điểm khi giáo viên chấm xong phần tự luận."
          : "Có điểm ngay sau khi nộp."
        : "Điểm được công bố sau khi đề đóng.",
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
