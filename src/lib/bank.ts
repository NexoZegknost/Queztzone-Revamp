import { letter } from "./layout";
import { textMathError } from "./math";
import { newId } from "./storage";

// Kiểu dữ liệu theo docs/question-api.md.
export type Status = "draft" | "active" | "archived";
export type Chapter = { id: string; title: string };
export type Bank = { id: string; title: string; questionCount: number; chapters: Chapter[] };

export type ListedQuestion = {
  number: number;
  type: "multiple_choice";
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
  content: { options: { id: string; text: string }[]; multiple: boolean; fixedOrder: boolean };
  answer: { correct: string[] };
};
// Loại câu mới: thêm vào union này, một nhánh trong missingParts và một phần soạn trong editor.tsx.
export type BankQuestion = MultipleChoice & {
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
};
export type Saved = { number: number; groupId: string | null; newVersion: boolean; regraded: number };
/** Câu do AI gợi ý. id phương án chỉ khác nhau trong một câu nên phải qua copyQuestion trước khi lưu. */
export type Suggestion = Pick<BankQuestion, "prompt" | "content" | "answer" | "explanation">;

export const STATUS: Record<Status, string> = { draft: "Nháp", active: "Đang dùng", archived: "Đã lưu trữ" };
export const TYPE = { multiple_choice: "Trắc nghiệm" };
export const LEVELS = [
  ["1", "1 (dễ nhất)"],
  ["2", "2"],
  ["3", "3"],
  ["4", "4"],
  ["5", "5 (khó nhất)"],
] as const;

export const newOption = () => ({ id: newId(), text: "" });

export const blankQuestion = (
  like: Pick<BankQuestion, "chapterId" | "level" | "group"> = { chapterId: null, level: null, group: null },
): BankQuestion => ({
  type: "multiple_choice",
  prompt: "",
  content: { options: Array.from({ length: 4 }, newOption), multiple: false, fixedOrder: false },
  answer: { correct: [] },
  explanation: "",
  status: "draft",
  chapterId: like.chapterId,
  level: like.level,
  group: like.group,
});

/** Bản sao có id phương án riêng. */
export function copyQuestion(q: BankQuestion): BankQuestion {
  const options = q.content.options.map(({ text }) => ({ ...newOption(), text }));
  const correct = options.filter((_, i) => q.answer.correct.includes(q.content.options[i].id)).map((o) => o.id);
  return { ...blankQuestion(q), prompt: q.prompt, explanation: q.explanation, content: { ...q.content, options }, answer: { correct } };
}

/** Những gì còn thiếu để đưa câu hỏi vào sử dụng. */
export function missingParts(q: BankQuestion) {
  const { options } = q.content;
  const empty = options.flatMap((o, i) => (o.text.trim() ? [] : [letter(i)]));
  const texts = [q.group?.prompt ?? "", q.prompt, ...options.map((o) => o.text), q.explanation];
  return [
    q.group && !q.group.prompt.trim() && "chưa có phần dùng chung",
    !q.prompt.trim() && "chưa có đề bài",
    empty.length > 0 && `chưa có phương án ${empty.join(", ")}`,
    !q.answer.correct.length && "chưa chọn đáp án đúng",
    texts.some(textMathError) && "có công thức chưa đúng",
  ].filter((part) => part !== false && part !== null);
}
