import readXlsxFile from "read-excel-file/universal-single-thread";
import { expect, test } from "vitest";
import type { ListedAttempt } from "./manage";
import { scoresWorkbook } from "./scores-xlsx";
import { commonMistake, groupShares, percent, remarks, type ExamStats, type QuestionStat } from "./stats";

const option = (text: string, count: number, correct = false) => ({ text, count, correct });
const question: QuestionStat = {
  number: 12, old: false, type: "multiple_choice", prompt: "Tính $1 + 1$", chapter: "Số học", level: 2,
  count: 10, right: 5, partial: 0, wrong: 4, blank: 1, credit: 0.5, correlation: 0.4,
  tally: [option("1", 1), option("2", 5, true), option("3", 3)],
};

test("gộp theo nhãn, tính trung bình theo số lượt", () => {
  const rows = [
    { chapter: "A", count: 1, credit: 1 },
    { chapter: "B", count: 2, credit: 0.5 },
    { chapter: "A", count: 3, credit: 0 },
  ];
  expect(groupShares(rows, (r) => ({ label: r.chapter }))).toEqual([
    { label: "A", count: 4, credit: 0.25 },
    { label: "B", count: 2, credit: 0.5 },
  ]);
  expect(percent(0.256)).toBe("26%");
  expect(percent(-0.05)).toBe("−5%");
});

test("phương án sai hay chọn", () => {
  expect(commonMistake(question)).toEqual({ name: "C", count: 3 });
  expect(commonMistake({ ...question, tally: [option("1", 0), option("2", 5, true)] })).toBeUndefined();
  expect(commonMistake({ ...question, type: "numeric", tally: [option("-1.5", 2)] })).toEqual({ name: "−1,5", count: 2 });
  expect(commonMistake({ ...question, type: "true_false" })).toBeUndefined();
});

test("nhận xét chỉ có khi đủ lượt", () => {
  expect(remarks(question)).toEqual([]);
  expect(remarks({ ...question, credit: 0.2 })).toEqual(["Quá khó"]);
  expect(remarks({ ...question, credit: 1 })).toEqual(["Quá dễ"]);
  expect(remarks({ ...question, credit: 0.2, count: 4 })).toEqual([]);
  expect(remarks({ ...question, right: 2 })).toEqual(["Nên xem lại đề và đáp án"]);
  expect(remarks({ ...question, correlation: -0.3 })).toEqual([]);
  expect(remarks({ ...question, count: 20, correlation: -0.3 })).toEqual(["Nên xem lại đề và đáp án"]);
});

test("file Excel đọc lại được", async () => {
  const attempt: ListedAttempt = {
    id: "1", learnerName: '=1+1 <An> & "Bình"\u0001', email: null, retry: false,
    startedAt: "2026-12-25T01:00:00Z", submittedAt: "2026-12-25T01:30:00Z", durationSeconds: 1800,
    score: 7.5, maxScore: 10, answered: 9, questionCount: 10, secondsLeft: null, extraMinutes: 0, deviceConflicts: 0, resumeCode: null,
  };
  const running = { ...attempt, id: "2", learnerName: "Chi", startedAt: "2026-12-25T00:00:00Z", submittedAt: null, durationSeconds: null, score: null };
  const stats = { questions: [question] } as ExamStats;
  const sheets = await readXlsxFile(scoresWorkbook([attempt, running], stats).slice().buffer as ArrayBuffer);
  expect(sheets.map((s) => s.sheet)).toEqual(["Bảng điểm", "Thống kê câu hỏi"]);
  const [, first, second] = sheets[0].data;
  expect(first.slice(0, 5)).toEqual([1, "Chi", "Khách", "Đang làm", null]);
  expect(second.slice(0, 7)).toEqual([2, '=1+1 <An> & "Bình"', "Khách", "Đã nộp", 7.5, 10, 0.75]);
  expect((second[7] as unknown as Date).toISOString()).toBe("2026-12-25T08:00:00.000Z"); // giờ Việt Nam
  expect(second[9]).toBe(30);
  expect(sheets[1].data[1].slice(0, 5)).toEqual(["#12", "Trắc nghiệm", "Số học", 2, "Tính $1 + 1$"]);
  expect(sheets[1].data[1][11]).toBe("C (3 lượt)");
});
