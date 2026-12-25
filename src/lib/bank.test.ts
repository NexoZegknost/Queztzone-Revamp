import { expect, test } from "vitest";
import {
  blankBody,
  blankQuestion,
  copyQuestion,
  missingParts,
  type BankQuestion,
  type MultipleChoice,
  type Numeric,
  type TrueFalse,
} from "./bank";

type Of<T> = BankQuestion & T;

test("says what a question still needs", () => {
  const q = blankQuestion() as Of<MultipleChoice>;
  expect(missingParts(q)).toEqual(["chưa có đề bài", "chưa có phương án A, B, C, D", "chưa chọn đáp án đúng"]);
  q.prompt = "Tính $\\frac{1$";
  q.content.options.forEach((o) => (o.text = "1"));
  q.answer.correct = [q.content.options[1].id];
  expect(missingParts(q)).toEqual(["có công thức chưa đúng"]);
  q.prompt = "Tính $1$";
  expect(missingParts(q)).toEqual([]);
  q.group = { id: null, prompt: " ", chapterId: null, level: null };
  expect(missingParts(q)).toEqual(["chưa có phần dùng chung"]);
});

test("a copy keeps the right answer under new ids", () => {
  const q = blankQuestion() as Of<MultipleChoice>;
  q.content.options.forEach((o, i) => (o.text = String(i)));
  q.answer.correct = [q.content.options[2].id];
  const copy = copyQuestion(q) as typeof q;
  expect(copy.content.options[2].id).not.toBe(q.content.options[2].id);
  expect(copy.answer.correct).toEqual([copy.content.options[2].id]);
});

test("true/false and short answers", () => {
  const q = blankQuestion(undefined, blankBody("true_false")) as Of<TrueFalse>;
  q.prompt = "Đề";
  const [a, b] = q.content.statements;
  q.content.statements = [a, b];
  a.text = "một";
  q.answer.statements = { [b.id]: false };
  expect(missingParts(q)).toEqual(["chưa có ý b", "chưa chọn Đúng hay Sai cho ý a"]);
  const copy = copyQuestion(q) as typeof q;
  expect(copy.content.statements[1].id).not.toBe(b.id);
  expect(copy.answer.statements).toEqual({ [copy.content.statements[1].id]: false });

  const n = blankQuestion(undefined, blankBody("numeric")) as Of<Numeric>;
  n.prompt = "Đề";
  expect(missingParts(n)).toEqual(["chưa có đáp án"]);
  n.answer = { value: "1/2" };
  expect(missingParts(n)).toEqual(["đáp án chưa phải là số"]);
  n.answer = { value: "0,5" };
  expect(missingParts(n)).toEqual([]);
});
