import { isNumber } from "./answer";
import type { Option, QuestionType } from "./api";
import { letter, statementLetter } from "./layout";
import { textMathError } from "./math";
import { newId } from "./storage";

export { TYPE } from "./answer";

// Kiểu dữ liệu theo docs/question-api.md.
export type Status = "draft" | "active" | "archived";
export type Chapter = { id: string; title: string };
export type Bank = { id: string; title: string; questionCount: number; chapters: Chapter[] };
/** Ngân hàng của giáo viên khác, xem và chép được. */
export type SharedBank = Bank & { owner: string };
export type Banks = { banks: Bank[]; shared: SharedBank[] };

export type ListedQuestion = {
  number: number;
  type: QuestionType;
  prompt: string;
  status: Status;
  level: number | null;
  chapterId: string | null;
  groupId: string | null;
};
export type QuestionList = {
  questions: ListedQuestion[];
  groups: { id: string; prompt: string }[];
  total: number;
};

export type MultipleChoice = {
  type: "multiple_choice";
  content: { options: Option[]; multiple: boolean; fixedOrder: boolean };
  answer: { correct: string[] };
};
export type TrueFalse = {
  type: "true_false";
  content: { statements: Option[]; fixedOrder: boolean };
  answer: { statements: Record<string, boolean> };
};
export type Numeric = {
  type: "numeric";
  content: { exact: boolean; decimals: number | null };
  answer: { value: string };
};
// Loại câu mới: thêm vào union này, blankBody, copyBody, missingParts và một phần soạn trong editor.tsx.
export type Body = MultipleChoice | TrueFalse | Numeric;
export type BankQuestion = Body & {
  prompt: string;
  explanation: string;
  status: Status;
  level: number | null;
  chapterId: string | null;
  group: null | { id: string | null; prompt: string; chapterId: string | null; level: number | null };
};
export type SavedQuestion = BankQuestion & {
  number: number;
  bankId: string;
  used: boolean;
  siblings: { number: number; status: Status }[];
  previous: number | null;
  next: number | null;
  position: number | null;
  total: number;
  shared: boolean; // của giáo viên khác, chỉ xem
};
export type Saved = { number: number; groupId: string | null; newVersion: boolean; regraded: number };
/** Câu do AI gợi ý. id phương án chỉ khác nhau trong một câu nên phải qua copyQuestion trước khi lưu. */
export type Suggestion = Pick<BankQuestion & MultipleChoice, "prompt" | "content" | "answer" | "explanation">;

export const STATUS: Record<Status, string> = { draft: "Nháp", active: "Đang dùng", archived: "Đã lưu trữ" };
export const LEVELS = [
  ["1", "1 (dễ nhất)"],
  ["2", "2"],
  ["3", "3"],
  ["4", "4"],
  ["5", "5 (khó nhất)"],
] as const;

export const newOption = (): Option => ({ id: newId(), text: "" });
const newOptions = () => Array.from({ length: 4 }, newOption);

export function blankBody(type: QuestionType = "multiple_choice"): Body {
  if (type === "true_false")
    return { type, content: { statements: newOptions(), fixedOrder: false }, answer: { statements: {} } };
  if (type === "numeric") return { type, content: { exact: false, decimals: null }, answer: { value: "" } };
  return { type, content: { options: newOptions(), multiple: false, fixedOrder: false }, answer: { correct: [] } };
}

export const blankQuestion = (
  like: Pick<BankQuestion, "chapterId" | "level" | "group"> = { chapterId: null, level: null, group: null },
  body = blankBody(),
): BankQuestion => ({
  ...body,
  prompt: "",
  explanation: "",
  status: "draft",
  chapterId: like.chapterId,
  level: like.level,
  group: like.group,
});

/** Các phương án hoặc các ý. */
export const optionsOf = (q: Body) =>
  q.type === "multiple_choice" ? q.content.options : q.type === "true_false" ? q.content.statements : [];

/** Bản sao có id phương án và id ý riêng. */
export function copyQuestion(q: BankQuestion): BankQuestion {
  const ids = new Map(optionsOf(q).map(({ id }) => [id, newId()]));
  const copies = optionsOf(q).map(({ id, text }) => ({ id: ids.get(id)!, text }));
  const body: Body =
    q.type === "multiple_choice"
      ? {
          type: q.type,
          content: { ...q.content, options: copies },
          answer: { correct: q.answer.correct.map((id) => ids.get(id)!) },
        }
      : q.type === "true_false"
        ? {
            type: q.type,
            content: { ...q.content, statements: copies },
            answer: {
              statements: Object.fromEntries(
                Object.entries(q.answer.statements).map(([id, value]) => [ids.get(id)!, value]),
              ),
            },
          }
        : { type: q.type, content: q.content, answer: q.answer };
  return { ...blankQuestion(q, body), prompt: q.prompt, explanation: q.explanation };
}

function missingAnswer(q: Body) {
  if (q.type === "multiple_choice") return !q.answer.correct.length && "chưa chọn đáp án đúng";
  if (q.type === "numeric")
    return !q.answer.value.trim() ? "chưa có đáp án" : !isNumber(q.answer.value) && "đáp án chưa phải là số";
  const unset = q.content.statements.flatMap(({ id }, i) => (id in q.answer.statements ? [] : [statementLetter(i)]));
  return unset.length > 0 && `chưa chọn Đúng hay Sai cho ý ${unset.join(", ")}`;
}

/** Những gì còn thiếu để đưa câu hỏi vào sử dụng. */
export function missingParts(q: BankQuestion) {
  const options = optionsOf(q);
  const [name, letterOf] = q.type === "true_false" ? ["ý", statementLetter] : ["phương án", letter];
  const empty = options.flatMap((o, i) => (o.text.trim() ? [] : [letterOf(i)]));
  const texts = [q.group?.prompt ?? "", q.prompt, ...options.map((o) => o.text), q.explanation];
  return [
    q.group && !q.group.prompt.trim() && "chưa có phần dùng chung",
    !q.prompt.trim() && "chưa có đề bài",
    empty.length > 0 && `chưa có ${name} ${empty.join(", ")}`,
    missingAnswer(q),
    texts.some(textMathError) && "có công thức chưa đúng",
  ].filter((part) => part !== false && part !== null);
}
