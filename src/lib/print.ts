import { showNumber } from "./answer";
import type { Exam, Group, Option, Question } from "./api";
import { letter } from "./layout";

// Kiểu dữ liệu theo docs/manage-api.md, mục Đề in.
type Content<T> = Extract<Question, { type: T }>["content"];
type Printed = { number: number; groupId: string | null; prompt: string; points: number } & (
  | { type: "multiple_choice"; content: Content<"multiple_choice">; key: { correct: string[] } }
  | { type: "true_false"; content: Content<"true_false">; key: { statements: Record<string, boolean> } }
  | { type: "numeric"; content: Content<"numeric">; key: { value: string } }
  | { type: "fill_blank"; content: Content<"fill_blank">; key: { blanks: Record<string, string[]> } }
  | { type: "matching"; content: Content<"matching">; key: { pairs: Record<string, string> } }
  | { type: "ordering"; content: Content<"ordering">; key: { order: string[] } }
  | { type: "essay"; content: object; key: object }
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
    if (q.type === "matching") return { ...q, content: { ...q.content, right: arranged(q.content.right, options) } };
    if (q.type === "ordering") return { ...q, content: { items: arranged(q.content.items, options) } };
    return q;
  });
}

const letterOf = (options: Option[], id: string) => letter(options.findIndex((o) => o.id === id));

/** Đáp án viết gọn cho bảng đáp án: A, hoặc A, C, hoặc Đ S S Đ, hoặc một số, hoặc 1-C, 2-A, hoặc C - A - B. */
export function keyText(q: Printed) {
  switch (q.type) {
    case "multiple_choice":
      return q.content.options.flatMap((o, i) => (q.key.correct.includes(o.id) ? [letter(i)] : [])).join(", ");
    case "true_false":
      return q.content.statements.map((s) => (q.key.statements[s.id] ? "Đ" : "S")).join(" ");
    case "numeric":
      return showNumber(q.key.value, q.content.decimals);
    case "fill_blank":
      return q.content.blanks.map((id) => `(${id}) ${q.key.blanks[id].join(" / ")}`).join("; ");
    case "matching":
      return q.content.left.map(({ id }, i) => `${i + 1}-${letterOf(q.content.right, q.key.pairs[id])}`).join(", ");
    case "ordering":
      return q.key.order.map((id) => letterOf(q.content.items, id)).join(" - ");
    case "essay":
      return "Tự luận";
  }
}
