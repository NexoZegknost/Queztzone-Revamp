import { expect, test } from "vitest";
import { average } from "./classes";

test("trung bình bỏ qua bài chưa có điểm", () => {
  expect(average([])).toBeNull();
  expect(average([{ score: null, maxScore: null }])).toBeNull();
  expect(average([{ score: 5, maxScore: 10 }, { score: 20, maxScore: 20 }, { score: null, maxScore: null }])).toBe(75);
  expect(average([{ score: 0, maxScore: 10 }])).toBe(0);
});
