import { showNumber } from "./answer";
import type { Exam, Group, Option, Question } from "./api";
import { letter } from "./layout";

// Kiểu dữ liệu theo docs/manage-api.md, mục Đề in.
type Content<T> = Extract<Question, { type: T }>["content"];
type Printed = { number: number; groupId: string | null; prompt: string; points: number } & (
  | { type: "multiple_choice"; content: Content<"multiple_choice">; key: { correct: string[] } }
  | { type: "true_false"; content: Content<"true_false">; key: { statements: Record<string, boolean> } }
  | { type: "numeric"; content: Content<"numeric">; key: { value: string } }
);
export type PrintedPaper = Pick<
  Exam,
  "title" | "timeLimitMinutes" | "totalPoints" | "penalizeWrong" | "penaltyRate" | "trueFalseScale"
> & {
  groups: Group[];
  questions: Printed[];
  versions: { code: string; questions: { question: number; options: string[] | null }[] }[];
};
export type ListedPrint = { id: string; createdAt: string; questionCount: number; codes: string[] };

const arranged = (options: Option[], order: string[] | null) =>
  order ? order.map((id) => options.find((o) => o.id === id)!) : options;

/** Các câu của một mã đề, theo thứ tự in ra. */
export function versionQuestions({ questions }: PrintedPaper, version: PrintedPaper["versions"][number]) {
  return version.questions.map(({ question, options }): Printed => {
    const q = questions[question];
    if (q.type === "multiple_choice")
      return { ...q, content: { ...q.content, options: arranged(q.content.options, options) } };
    if (q.type === "true_false")
      return { ...q, content: { ...q.content, statements: arranged(q.content.statements, options) } };
    return q;
  });
}

/** Đáp án viết gọn cho bảng đáp án: A, hoặc A, C, hoặc Đ S S Đ, hoặc một số. */
export function keyText(q: Printed) {
  switch (q.type) {
    case "multiple_choice":
      return q.content.options.flatMap((o, i) => (q.key.correct.includes(o.id) ? [letter(i)] : [])).join(", ");
    case "true_false":
      return q.content.statements.map((s) => (q.key.statements[s.id] ? "Đ" : "S")).join(" ");
    case "numeric":
      return showNumber(q.key.value, q.content.decimals);
  }
}
