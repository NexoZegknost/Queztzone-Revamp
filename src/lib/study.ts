import type { Question, ResultQuestion } from "./api";

// Kiểu dữ liệu theo docs/api.md, phần "Ôn tập". Ngày có dạng 2026-12-31, theo giờ Việt Nam.
export type Study = {
  due: number;
  scheduled: number;
  nextOn: string | null;
  streak: number;
  bestStreak: number;
  today: string;
  days: string[];
  attempts: number;
  reviews: number;
  mastered: number;
};
type Scheduled = { number: number; step: number };
export type ReviewQuestion = Question & Scheduled;
export type Reviewed = { question: ResultQuestion & Scheduled; nextOn: string | null };

/** 2026-12-31 thành 31/12. */
export const dayMonth = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}`;

/** Bảy ngày gần nhất, hôm nay ở cuối. */
export function lastWeek({ today, days }: Pick<Study, "today" | "days">) {
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + i - 6);
    const day = date.toISOString().slice(0, 10);
    return { day, name: ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][date.getUTCDay()], studied: days.includes(day) };
  });
}

/** Mỗi loại có vài mốc, đạt tới mốc nào thì có huy hiệu đó. Các số này chỉ tăng nên huy hiệu không bị mất. */
export const badges = [
  { key: "bestStreak", name: "Đều đặn", unit: "ngày liên tiếp", goals: [3, 7, 30, 100] },
  { key: "attempts", name: "Chăm làm bài", unit: "bài đã nộp", goals: [1, 10, 50, 200] },
  { key: "reviews", name: "Chăm ôn", unit: "lần ôn câu sai", goals: [10, 50, 200, 1000] },
  { key: "mastered", name: "Nhớ lâu", unit: "câu đã thuộc", goals: [1, 10, 50, 200] },
] as const;

/** Mốc kế tiếp, hoặc undefined khi đã đạt hết. */
export const nextGoal = (value: number, goals: readonly number[]) => goals.find((goal) => value < goal);
