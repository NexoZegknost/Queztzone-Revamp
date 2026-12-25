import type { Mode } from "./api";
import type { ListedExam } from "./manage";

// Kiểu dữ liệu theo docs/class-api.md.
export type ListedClass = {
  id: string;
  title: string;
  code: string;
  open: boolean;
  memberCount: number;
  examCount: number;
};

export type Member = { id: string; name: string; email: string | null; joinedAt: string };
/** Không có dòng nào cho học sinh chưa bắt đầu làm. */
export type ClassResult = {
  memberId: string;
  examId: string;
  running: boolean;
  submitted: number; // số lượt đã nộp
  score: number | null; // của lượt cao nhất; null: chưa nộp hoặc chờ chấm
  maxScore: number | null;
};
export type OwnClass = Pick<ListedClass, "id" | "title" | "code" | "open"> & {
  members: Member[];
  exams: Pick<ListedExam, "id" | "code" | "title" | "mode" | "access" | "state" | "opensAt" | "closesAt">[];
  results: ClassResult[];
};

export type AssignedExam = {
  code: string;
  title: string;
  mode: Mode;
  state: ListedExam["state"];
  opensAt: string | null;
  closesAt: string | null;
  running: boolean;
  submitted: number;
  score: number | null; // null: chưa nộp, chưa công bố hoặc chờ chấm
  maxScore: number | null;
};
export type JoinedClass = { id: string; title: string; owner: string; exams: AssignedExam[] };
export type FoundClass = { code: string; title: string; owner: string; joined: boolean; signedIn: boolean };

export const classUrl = (code: string) => `${location.origin}/lop/${code}`;

/** Trung bình của điểm trên điểm tối đa, theo phần trăm. null khi chưa có bài nào được chấm. */
export function average(results: Pick<ClassResult, "score" | "maxScore">[]) {
  const shares = results.flatMap((r) => (r.score === null || !r.maxScore ? [] : [r.score / r.maxScore]));
  return shares.length ? Math.round((shares.reduce((a, b) => a + b, 0) / shares.length) * 100) : null;
}
