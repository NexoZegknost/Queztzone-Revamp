import { blanksIn, isNumber } from "./answer";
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
export type FillBlank = {
  type: "fill_blank";
  content: { blanks: string[]; caseSensitive: boolean }; // blanks do server lấy từ đề bài
  answer: { blanks: Record<string, string[]> };
};
export type Matching = {
  type: "matching";
  content: { left: Option[]; right: Option[] }; // right gồm cả các vế gây nhiễu
  answer: { pairs: Record<string, string> };
};
export type Ordering = { type: "ordering"; content: { items: Option[] }; answer: { order: string[] } };
export type Essay = { type: "essay"; content: object; answer: object };
// Loại câu mới: thêm vào union này, blankBody, copyBody, missingParts và một phần soạn trong editor.tsx.
export type Body = MultipleChoice | TrueFalse | Numeric | FillBlank | Matching | Ordering | Essay;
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
  if (type === "fill_blank") return { type, content: { blanks: [], caseSensitive: false }, answer: { blanks: {} } };
  if (type === "matching") {
    const [left, right] = [newOptions(), newOptions()];
    return { type, content: { left, right }, answer: { pairs: Object.fromEntries(left.map((l, i) => [l.id, right[i].id])) } };
  }
  if (type === "essay") return { type, content: {}, answer: {} };
  if (type === "ordering") {
    const items = newOptions();
    return { type, content: { items }, answer: { order: items.map((item) => item.id) } };
  }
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

/** Các phương án, các ý hoặc các mục. */
export function optionsOf({ content }: Body) {
  if ("options" in content) return content.options;
  if ("statements" in content) return content.statements;
  if ("items" in content) return content.items;
  return "left" in content ? [...content.left, ...content.right] : [];
}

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
        : q.type === "matching"
          ? {
              type: q.type,
              content: { left: copies.slice(0, q.content.left.length), right: copies.slice(q.content.left.length) },
              answer: {
                pairs: Object.fromEntries(Object.entries(q.answer.pairs).map(([l, r]) => [ids.get(l)!, ids.get(r)!])),
              },
            }
          : q.type === "ordering"
            ? { type: q.type, content: { items: copies }, answer: { order: q.answer.order.map((id) => ids.get(id)!) } }
            : ({ type: q.type, content: q.content, answer: q.answer } as Body);
  return { ...blankQuestion(q, body), prompt: q.prompt, explanation: q.explanation };
}

function missingAnswer(q: BankQuestion) {
  if (q.type === "multiple_choice") return !q.answer.correct.length && "chưa chọn đáp án đúng";
  if (q.type === "numeric")
    return !q.answer.value.trim() ? "chưa có đáp án" : !isNumber(q.answer.value) && "đáp án chưa phải là số";
  if (q.type === "fill_blank") {
    const blanks = blanksIn(q.prompt);
    const unset = blanks.filter((id) => !q.answer.blanks[id]?.some((text) => text.trim()));
    if (!blanks.length) return "đề bài chưa có chỗ trống";
    if (blanksIn(q.prompt.replace(/\\\$|\$\$[^]*?\$\$|\$[^$]*\$/g, "")).length < blanks.length) return "chỗ trống không đặt được trong công thức";
    return unset.length > 0 && `chưa có đáp án cho chỗ trống ${unset.join(", ")}`;
  }
  if (q.type === "matching")
    return q.content.left.some(({ id }) => !(id in q.answer.pairs)) && "chưa nối đủ các cặp";
  if (q.type === "ordering" || q.type === "essay") return false;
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
    empty.length > 0 &&
      (q.type === "matching" || q.type === "ordering"
        ? `còn ${empty.length} mục chưa có nội dung`
        : `chưa có ${name} ${empty.join(", ")}`),
    missingAnswer(q),
    texts.some(textMathError) && "có công thức chưa đúng",
  ].filter((part) => part !== false && part !== null);
}
