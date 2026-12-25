import { expect, test } from "vitest";
import { blankQuestion, copyQuestion, missingParts } from "./bank";

test("says what a question still needs", () => {
  const q = blankQuestion();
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
  const q = blankQuestion();
  q.content.options.forEach((o, i) => (o.text = String(i)));
  q.answer.correct = [q.content.options[2].id];
  const copy = copyQuestion(q);
  expect(copy.content.options[2].id).not.toBe(q.content.options[2].id);
  expect(copy.answer.correct).toEqual([copy.content.options[2].id]);
});
