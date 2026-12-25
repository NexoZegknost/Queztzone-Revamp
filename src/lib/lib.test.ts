import { describe, expect, it } from "vitest";
import { flipSign, isNumber, isRightNumber, missing } from "./answer";
import { clock, duration, plainCode, points } from "./format";
import { addHighlight } from "./highlight";
import { choiceGrid, columnChoices, groupLabel, sheetRows, splitPages } from "./layout";

describe("columnChoices", () => {
  it("never leaves a choice alone", () => {
    expect(columnChoices(2)).toEqual([2, 1]);
    expect(columnChoices(3)).toEqual([3, 1]);
    expect(columnChoices(4)).toEqual([4, 2, 1]);
    expect(columnChoices(5)).toEqual([5, 3, 1]);
    expect(columnChoices(6)).toEqual([6, 3, 2, 1]);
    expect(columnChoices(7)).toEqual([7, 4, 1]);
    expect(columnChoices(8)).toEqual([8, 4, 3, 2, 1]);
    expect(columnChoices(10)).toEqual([10, 5, 2, 1]);
  });

  it("fills every row to the right edge", () => {
    for (let n = 2; n <= 10; n++)
      for (const columns of columnChoices(n)) {
        const { tracks, span } = choiceGrid(n, columns);
        for (let row = 0; row < n; row += columns) {
          const width = Array.from({ length: Math.min(columns, n - row) }, (_, i) => span(row + i));
          expect(width.reduce((a, b) => a + b)).toBe(tracks);
        }
      }
  });
});

it("splits questions into pages", () => {
  const questions = [{ groupId: null }, { groupId: "a" }, { groupId: "a" }, { groupId: "b" }, { groupId: null }];
  expect(splitPages(questions, "full", null)).toEqual([[0, 1, 2, 3, 4]]);
  expect(splitPages(questions, "paged", 2)).toEqual([[0, 1], [2, 3], [4]]);
  expect(splitPages(questions, "grouped", null)).toEqual([[0], [1, 2], [3], [4]]);
});

it("rounds the answer sheet up to a multiple of 10", () => {
  expect([16, 32, 40].map(sheetRows)).toEqual([20, 40, 40]);
});

it("names the questions of a group", () => {
  expect(groupLabel([7, 8])).toBe("Dùng cho câu 8 và câu 9");
  expect(groupLabel([7, 8, 9])).toBe("Dùng cho câu 8 đến câu 10");
});

it("merges overlapping highlights of the same text only", () => {
  const a = { target: "q1", start: 0, end: 5 };
  const b = { target: "q2", start: 0, end: 5 };
  expect(addHighlight([a, b], { target: "q1", start: 3, end: 9 })).toEqual([
    b,
    { target: "q1", start: 0, end: 9 },
  ]);
});

it("formats numbers, time and codes", () => {
  expect(clock(65)).toBe("1:05");
  expect(clock(3661)).toBe("1:01:01");
  expect(duration(648)).toBe("10 phút 48 giây");
  expect(points(-0.25)).toBe("−0,25");
  expect(plainCode(" ex-7kqm 2xrb")).toBe("EX7KQM2XRB");
});

it("accepts the numbers the server accepts", () => {
  for (const text of ["4", "4,0", " 4.00 ", "-2.5", "−2,5", "+1"]) expect(isNumber(text), text).toBe(true);
  for (const text of ["", "-", "4,", ",5", "1/2", "1.000,5", "bốn"]) expect(isNumber(text), text).toBe(false);
  expect(["2,5", "-2,5", "−2,5", "", "-"].map(flipSign)).toEqual(["-2,5", "2,5", "2,5", "-", ""]);
});

it("tells what an answer still lacks", () => {
  const statements = ["a", "b"].map((id) => ({ id, text: id }));
  const trueFalse = { type: "true_false", content: { statements } } as const;
  expect(missing(trueFalse, null)).toBe("Chưa trả lời");
  expect(missing(trueFalse, { statements: { a: false } })).toBe("Mới chọn 1 trên 2 ý");
  expect(missing(trueFalse, { statements: { a: false, b: true } })).toBe("");
  const numeric = { type: "numeric", content: {} } as const;
  expect(missing(numeric, { text: "4," })).toBe("Câu trả lời chưa phải là số");
  expect(missing(numeric, { text: "4,5" })).toBe("");
});

it("marks a tried number like the server does", () => {
  const free = (decimals: number | null = null) => ({ exact: false, decimals });
  const exact = (decimals: number) => ({ exact: true, decimals });
  for (const [content, key, text, right] of [
    [free(), "4.0", "4", true],
    [free(), "4", "4,00", true],
    [free(), "4", "4.1", false],
    [free(), "0", "-0", true],
    [free(), "-2,5", "−2.5", true],
    [free(), "-2.5", "2.5", false],
    [free(2), "2.4565", "2,457", true],
    [free(2), "2.4565", "2.45", false],
    [exact(3), "4", "4,000", true],
    [exact(3), "4", "4", false],
    [exact(3), "2.4565", "2.457", true],
    [exact(3), "2.4565", "2.4565", false],
    [exact(2), "1.005", "1.01", true],
    [exact(2), "-1.005", "-1.01", true],
    [exact(1), "9.96", "10.0", true],
    [exact(0), "7", "7.0", false],
  ] as const)
    expect(isRightNumber(content, key, text), `${key} ${text}`).toBe(right);
});
