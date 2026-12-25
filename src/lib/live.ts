import type { Group, Question, ResultQuestion } from "./api";

// Kiểu dữ liệu theo docs/live-api.md.
export type Ranked = { place: number; learnerName: string; score: number; mine: boolean };
export type Live = {
  phase: "lobby" | "ready" | "question" | "answer" | "ended";
  position: number;
  total: number;
  seconds: number | null; // tới lúc câu mở ra, rồi tới lúc hết giờ
  players: number;
  groups?: Group[];
  question?: Question | ResultQuestion;
  ranking?: Ranked[];
};
export type PlayerLive = Live & { version: string; locked: boolean; title?: string; learnerName?: string };
export type Room = {
  title: string;
  code: string;
  live: boolean;
  room: null | (Live & { answered: number; scored: number; names?: string[] });
};

/** Server bỏ bớt phần không đổi khi version vẫn như cũ. */
export const mergeLive = (old: PlayerLive | undefined, next: PlayerLive): PlayerLive =>
  old?.version === next.version ? { ...old, ...next } : { title: old?.title, learnerName: old?.learnerName, ...next };

/** Bao nhiêu mili giây nữa thì hỏi lại server; null: không cần hỏi nữa. */
export function nextPoll(live: Pick<Live, "phase" | "seconds"> | null) {
  const left = (live?.seconds ?? 0) * 1000;
  if (!live || live.phase === "ended") return null;
  if (live.phase === "ready") return left + 30; // cả lớp cùng lấy câu hỏi ngay lúc câu mở ra
  // Hết giờ rồi thì đáp án sắp có.
  if (live.phase === "question") return left ? Math.min(2000, left + 100) : 500;
  return 2000;
}
