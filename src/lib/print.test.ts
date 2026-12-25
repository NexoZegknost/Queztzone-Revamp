import { expect, test } from "vitest";
import { showNumber } from "./answer";
import { keyText, versionQuestions, type PrintedPaper } from "./print";

const options = ["a", "b", "c"].map((id) => ({ id, text: id }));
const base = { groupId: null, prompt: "?", points: 1 };
const paper: PrintedPaper = {
  title: "Giữa kỳ",
  timeLimitMinutes: 45,
  totalPoints: 10,
  penalizeWrong: false,
  penaltyRate: null,
  trueFalseScale: "even",
  groups: [],
  questions: [
    { ...base, number: 1, type: "multiple_choice", content: { options }, key: { correct: ["a"] } },
    { ...base, number: 2, type: "multiple_choice", content: { options, multiple: true }, key: { correct: ["a", "b"] } },
    { ...base, number: 3, type: "true_false", content: { statements: options }, key: { statements: { a: true, b: false, c: false } } },
    { ...base, number: 4, type: "numeric", content: {}, key: { value: "-1.5" } },
    { ...base, number: 5, type: "matching", content: { left: ["x", "y"].map((id) => ({ id, text: id })), right: options }, key: { pairs: { x: "a", y: "c" } } },
    { ...base, number: 6, type: "ordering", content: { items: options }, key: { order: ["b", "a", "c"] } },
    { ...base, number: 7, type: "fill_blank", content: { blanks: ["2", "1"] }, key: { blanks: { 1: ["Huế"], 2: ["Hà Nội", "Thủ đô"] } } },
    { ...base, number: 8, type: "essay", content: {}, key: {} },
  ],
  versions: [
    { code: "101", questions: [0, 1, 2, 3, 4, 5, 6, 7].map((question) => ({ question, options: null })) },
    {
      code: "102",
      questions: [
        { question: 3, options: null },
        ...[2, 1, 0, 4, 5].map((question) => ({ question, options: ["c", "a", "b"] })),
      ],
    },
  ],
};

test("đáp án số được làm tròn như đề yêu cầu", () => {
  expect(showNumber("1.41421356", 3)).toBe("1,414");
  expect(showNumber("-0.005", 2)).toBe("−0,01");
  expect(showNumber("2.5", 0)).toBe("3");
  expect(showNumber("4", 2)).toBe("4,00");
  expect(showNumber("-1.5", null)).toBe("−1,5");
});

test("đáp án đi theo thứ tự câu và phương án của từng mã đề", () => {
  const keys = paper.versions.map((v) => versionQuestions(paper, v).map(keyText));
  expect(keys).toEqual([
    ["A", "A, B", "Đ S S", "−1,5", "1-A, 2-C", "B - A - C", "(2) Hà Nội / Thủ đô; (1) Huế", "Tự luận"],
    ["−1,5", "S Đ S", "B, C", "B", "1-B, 2-A", "C - B - A"],
  ]);
  expect(versionQuestions(paper, paper.versions[1]).map((q) => q.number)).toEqual([4, 3, 2, 1, 5, 6]);
});
