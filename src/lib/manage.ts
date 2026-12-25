import type { Exam, ExamSummary, QuestionType } from "./api";

// Kiểu dữ liệu theo docs/manage-api.md.
export type Part = {
  chapterId: string | null;
  level: number | null;
  type: QuestionType | null;
  draw: "all" | "random" | "split";
  groupSize: number | null;
  drawCount: number | null;
  points: number;
};
export type Drawable = {
  partUnits: number[];
  questionCount: number;
  splitAttempts: number | null;
  types: QuestionType[];
  hasMultipleAnswers: boolean;
  problem: string;
};
export type Package = Drawable & { id: string; bankId: string; title: string; examCount: number; parts: Part[] };
export type Tried = Drawable & { bankTypes: QuestionType[]; papers: [number[], number[]] | null };

export type Settings = Pick<
  Exam,
  | "title"
  | "description"
  | "rules"
  | "infoFields"
  | "opensAt"
  | "closesAt"
  | "timeLimitMinutes"
  | "maxAttempts"
  | "showScore"
  | "showAnswers"
  | "display"
  | "questionsPerPage"
  | "totalPoints"
  | "penalizeWrong"
  | "penaltyRate"
  | "trueFalseScale"
  | "mode"
  | "questionSeconds"
  | "live"
> & {
  packageId: string;
  access: "private" | "restricted" | "public";
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  allowGuests: boolean;
  safekey: string | null;
  requireJoinkey: boolean;
  scoring: "fair" | "free";
  multiplyByLevel: boolean;
  points: { number: number; points: number }[];
  emailScores: boolean;
};
export type OwnExam = Settings & { code: string; attemptCount: number; hiddenReason: string | null };
export type ListedExam = ExamSummary &
  Pick<Exam, "state" | "maxAttempts"> & { id: string; access: Settings["access"]; attemptCount: number; newFeedback: number; ungraded: number; hidden: boolean };

export type ListedFeedback = {
  id: string;
  learnerName: string;
  email: string | null;
  startedAt: string;
  position: number | null; // null: về cả bài
  number: number | null;
  message: string;
  createdAt: string;
  read: boolean;
};

export type ListedEssay = {
  id: string;
  attemptId: string;
  position: number;
  learnerName: string;
  email: string | null;
  submittedAt: string;
  number: number;
  groupPrompt: string;
  prompt: string;
  explanation: string;
  essay: string;
  points: number;
  score: number | null; // null: chưa chấm
  comment: string;
};

export type ListedAttempt = {
  id: string;
  learnerName: string;
  email: string | null;
  retry: boolean; // luyện lại các câu sai của một lượt trước
  startedAt: string;
  submittedAt: string | null;
  durationSeconds: number | null;
  score: number | null;
  maxScore: number;
  answered: number;
  questionCount: number;
  secondsLeft: number | null;
  extraMinutes: number;
  deviceConflicts: number;
  resumeCode: string | null;
};
export type Joinkey = { code: string; usedAt: string | null; usedBy: string | null; sentTo: string | null };

export type Invitation = {
  id: string;
  email: string;
  status: "waiting" | "invited" | "reminded" | "submitted" | "declined";
  invitedAt: string | null;
  remindedAt: string | null;
};

export const ACCESS = { private: "Riêng tư", restricted: "Hạn chế", public: "Công khai" };
export const INFO_FIELDS = [
  ["owner", "Người tạo"],
  ["opens_at", "Giờ mở"],
  ["closes_at", "Giờ đóng"],
  ["max_attempts", "Số lần làm"],
  ["time_limit", "Thời gian làm bài"],
  ["rules", "Quy chế"],
] as const;

export const newSettings = (packageId: string): Settings => ({
  title: "",
  mode: "exam",
  live: false,
  questionSeconds: null,
  packageId,
  description: "",
  rules: "",
  infoFields: INFO_FIELDS.map(([id]) => id),
  access: "restricted",
  shuffleQuestions: false,
  shuffleOptions: false,
  opensAt: null,
  closesAt: null,
  timeLimitMinutes: null,
  maxAttempts: null,
  allowGuests: true,
  safekey: null,
  requireJoinkey: false,
  showScore: "after_submit",
  showAnswers: "after_submit",
  display: "full",
  questionsPerPage: null,
  scoring: "fair",
  multiplyByLevel: false,
  trueFalseScale: "even",
  totalPoints: 10,
  penalizeWrong: false,
  penaltyRate: null,
  points: [],
  emailScores: true,
});

/** Không đếm được số lần làm của khách, trừ khi mỗi lượt tốn một joinkey. */
export const guestsUncounted = (s: Settings) => !!s.maxAttempts && !s.requireJoinkey;

/** Chỉnh các thiết lập phụ thuộc nhau, để tổ hợp gửi đi luôn được server nhận. */
export function normalize(input: Settings): Settings {
  const s = { ...input };
  if (s.mode !== "exam")
    // Từng câu một, biết đáp án ngay.
    Object.assign(s, {
      display: "paged",
      questionsPerPage: 1,
      showScore: "after_submit",
      showAnswers: "after_submit",
      penalizeWrong: false,
    } satisfies Partial<Settings>);
  if (s.mode === "arena") {
    s.maxAttempts = 1;
    s.timeLimitMinutes = null;
    s.questionSeconds ??= 30;
  } else {
    s.questionSeconds = null;
    s.live = false;
  }
  const next = { ...s };
  if (guestsUncounted(s)) next.allowGuests = false;
  if (!s.closesAt) {
    // Không có giờ đóng thì không công khai đáp án, để đáp án đang ẩn không bị lộ.
    if (s.showAnswers === "after_close") next.showAnswers = "never";
    next.showScore = "after_submit";
  } else if (s.showScore === "after_close" && s.showAnswers === "after_submit") next.showAnswers = "after_close";
  next.questionsPerPage = s.display === "paged" ? (s.questionsPerPage ?? 5) : null;
  if (s.scoring === "free") next.multiplyByLevel = false;
  else next.points = [];
  if (!s.penalizeWrong) next.penaltyRate = null;
  return next;
}

export type Section = "content" | "display" | "scoring" | "time";

const whole = (n: number | null) => n === null || (Number.isInteger(n) && n > 0 && n <= 100_000);

/** Lỗi của từng phần, theo thứ tự trên trang. */
export function findErrors(s: Settings): Partial<Record<Section, string>> {
  const errors: Partial<Record<Section, string>> = {};
  if (!s.title.trim()) errors.content = "Nhập tên bài.";
  else if (!s.packageId) errors.content = "Chọn gói câu hỏi.";
  if (!whole(s.questionsPerPage)) errors.display = "Số câu mỗi trang phải là số nguyên lớn hơn 0.";
  if (s.totalPoints !== null && !(s.totalPoints >= 0.01 && s.totalPoints < 10_000))
    errors.scoring = "Thang điểm phải lớn hơn 0 và nhỏ hơn 10.000.";
  else if (s.penaltyRate !== null && !(s.penaltyRate >= 0.0001 && s.penaltyRate <= 1))
    errors.scoring = "Mức trừ phải từ 0,01% đến 100% điểm của câu.";
  else if (s.points.some((p) => !(p.points >= 0.01 && p.points < 10_000)))
    errors.scoring = "Điểm mỗi câu phải lớn hơn 0 và nhỏ hơn 10.000.";
  if (s.opensAt && s.closesAt && s.closesAt <= s.opensAt) errors.time = "Giờ đóng phải sau giờ mở.";
  else if (!whole(s.timeLimitMinutes)) errors.time = "Số phút phải là số nguyên lớn hơn 0.";
  else if (!whole(s.questionSeconds)) errors.time = "Số giây mỗi câu phải là số nguyên lớn hơn 0.";
  else if (!whole(s.maxAttempts)) errors.time = "Số lần làm phải là số nguyên lớn hơn 0.";
  return errors;
}

// Ô chọn giờ không có múi giờ. Cả trang hiện giờ Việt Nam (xem dateTime), nên nhập cũng theo giờ Việt Nam.
export const toInputTime = (iso: string | null) =>
  iso ? new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 16) : "";
export const fromInputTime = (value: string) => (value ? new Date(`${value}:00+07:00`).toISOString() : null);

export function status(exam: Pick<ListedExam, "access" | "state"> & { hidden?: boolean }) {
  if (exam.hidden) return "Bị ẩn";
  if (exam.access === "private") return "Riêng tư";
  return { open: "Đang mở", not_open: "Sắp mở", closed: "Đã đóng" }[exam.state];
}

/** Tách danh sách email vừa dán, bỏ địa chỉ trùng. Server kiểm tra lại. */
export function readEmails(text: string) {
  const all = [...new Set(text.toLowerCase().split(/[\s,;]+/).filter(Boolean))];
  const valid = (email: string) => /^[!-?A-~]+@[a-z0-9.-]+\.[a-z0-9-]+$/.test(email);
  return { emails: all.filter(valid), invalid: all.filter((email) => !valid(email)) };
}

export const examUrl = (code: string) => `${location.origin}/bai/${code}`;
