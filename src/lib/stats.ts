import type { Mode, QuestionType } from "./api";
import { points } from "./format";
import { letter } from "./layout";

// Kiểu dữ liệu theo docs/manage-api.md và docs/api.md. Mọi tỉ lệ đi từ 0 đến 1.
export type Tally = { text: string; correct: boolean; count: number };
export type QuestionStat = {
  number: number;
  old: boolean; // đã có phiên bản mới hơn
  type: QuestionType;
  prompt: string;
  chapter: string | null;
  level: number | null;
  count: number;
  right: number;
  partial: number;
  wrong: number;
  blank: number;
  credit: number; // phần làm đúng trung bình
  correlation: number | null;
  tally: Tally[];
};
export type ExamStats = {
  attempts: number;
  ungraded: number;
  average: number | null;
  median: number | null;
  lowest: number | null;
  highest: number | null;
  averageSeconds: number | null;
  maxScore: number | null; // null: các lượt không cùng thang điểm
  histogram: number[];
  questions: QuestionStat[];
};

export type Skill = {
  bank: string;
  chapter: string | null;
  level: number | null;
  type: QuestionType;
  count: number;
  credit: number;
};
export type ProgressAttempt = {
  id: string;
  title: string;
  mode: Mode;
  submittedAt: string;
  score: number;
  maxScore: number;
};
export type Progress = { submitted: number; seconds: number; attempts: ProgressAttempt[]; skills: Skill[] };

export const percent = (share: number) => `${points(Math.round(share * 100))}%`;

export type Share = { label: string; note?: string; count: number; credit: number };

/** Gộp các dòng có cùng nhãn và ghi chú, theo thứ tự xuất hiện. */
export function groupShares<T extends { count: number; credit: number }>(
  rows: T[],
  describe: (row: T) => { label: string; note?: string },
): Share[] {
  const groups = new Map<string, Share>();
  for (const row of rows) {
    const name = describe(row);
    const key = JSON.stringify([name.label, name.note]);
    const group = groups.get(key) ?? { ...name, count: 0, credit: 0 };
    const count = group.count + row.count;
    groups.set(key, { ...group, count, credit: (group.credit * group.count + row.credit * row.count) / count });
  }
  return [...groups.values()];
}

export const NO_CHAPTER = "Chưa xếp chương";
export const levelLabel = ({ level }: { level: number | null }) => ({
  label: level === null ? "Chưa xếp mức độ" : `Mức ${level}`,
});
export const byLevel = <T extends { level: number | null }>(rows: T[]) =>
  rows.toSorted((a, b) => (a.level ?? 9) - (b.level ?? 9));

/** Đáp số như người làm đã ghi, theo cách viết của Việt Nam. */
export const numberText = (text: string) => text.replace(".", ",").replace("-", "−");

/** Câu trả lời sai gặp nhiều nhất. Câu đúng sai thì không có, vì mỗi ý được đếm riêng. */
export function commonMistake({ type, tally }: QuestionStat) {
  if (type === "true_false") return;
  const worst = tally.reduce<Tally | undefined>(
    (worst, row) => (!row.correct && row.count > (worst?.count ?? 0) ? row : worst),
    undefined,
  );
  return worst && { name: type === "numeric" ? numberText(worst.text) : letter(tally.indexOf(worst)), count: worst.count };
}

/** Tương quan với điểm cả bài thấp hơn mức này thì khó là do ngẫu nhiên. */
export const REVERSED = -0.2;

/** Nhận xét về một câu. Ít lượt quá thì chưa nói được gì. */
export function remarks(q: QuestionStat) {
  const mistake = commonMistake(q);
  return [
    q.count >= 5 && q.credit < 0.3 && "Quá khó",
    q.count >= 5 && q.credit > 0.9 && "Quá dễ",
    ((q.count >= 5 && !!mistake && mistake.count > q.right) || (q.count >= 20 && (q.correlation ?? 0) < REVERSED)) &&
      "Nên xem lại đề và đáp án",
  ].filter((text) => text !== false);
}
