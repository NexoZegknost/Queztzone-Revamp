// Kiểu dữ liệu theo docs/api.md.
export type ExamSummary = {
  code: string;
  title: string;
  owner: string;
  questionCount: number;
  timeLimitMinutes: number | null;
  opensAt: string | null;
  closesAt: string | null;
  needsSignIn: boolean;
  needsSafekey: boolean;
  needsJoinkey: boolean;
};

export type Me = { name: string; email: string; role: "learner" | "lecturer" };

export type Exam = ExamSummary & {
  state: "not_open" | "open" | "closed";
  description: string;
  rules: string;
  infoFields: ("owner" | "opens_at" | "closes_at" | "max_attempts" | "time_limit" | "rules")[];
  maxAttempts: number | null;
  display: "full" | "paged" | "grouped" | "paper";
  questionsPerPage: number | null;
  totalPoints: number | null;
  penalizeWrong: boolean;
  penaltyRate: number | null;
  hasMultipleAnswers: boolean;
  showScore: "after_submit" | "after_close";
  showAnswers: "after_submit" | "after_close" | "never";
  attemptsUsed: number | null; // null với khách
  attempt: null | {
    guest: boolean; // lượt của khách, kể cả khi sau đó đã đăng nhập
    submitted: boolean;
    learnerName: string;
    answered: number;
    questionCount: number;
    secondsLeft: number | null;
    inUseElsewhere: boolean;
  };
};

export type Answer = { selected: string[] };
export type Group = { id: string; prompt: string };
export type Question = {
  position: number;
  groupId: string | null;
  type: "multiple_choice";
  prompt: string;
  content: { options: { id: string; text: string }[]; multiple: boolean };
  points: number;
  penalty: number;
  answer: Answer | null;
  marked: boolean;
};

export type Attempt = {
  learnerName: string;
  resumeCode: string | null; // null với người đã đăng nhập
  secondsElapsed: number;
  secondsLeft: number | null;
  revision: number;
  previousClientId: string | null;
  highlights: unknown[];
  groups: Group[];
  questions: Question[];
};

export type Opened =
  | { status: "submitted"; attempt: null }
  | { status: "opened" | "warned"; attempt: Attempt };

export type ResultQuestion = Question & {
  number: number;
  score: number;
  key: { correct: string[] };
  explanation: string;
};

export type Result = {
  learnerName: string;
  startedAt: string;
  submittedAt: string;
  durationSeconds: number;
  submittedBecause: "time" | "devices" | null;
  questionCount: number;
  unanswered: number;
  score: number | null;
  maxScore: number;
  showScore: "after_submit" | "after_close";
  showAnswers: "after_submit" | "after_close" | "never";
  closesAt: string | null;
  groups: Group[];
  questions: ResultQuestion[] | null;
};

/** code là `error` trong docs/api.md, hoặc "offline" khi không tới được server. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const errorCode = (error: unknown) =>
  error instanceof ApiError ? error.code : "internal";

export const errorText = (error: unknown) =>
  error instanceof ApiError ? error.message : "Có lỗi xảy ra. Thử lại sau ít phút.";

/** Về trang chủ bằng cách tải lại cả trang, để không còn dữ liệu của tài khoản cũ. */
export async function signOut() {
  const response = await fetch("/auth/logout", { method: "POST" });
  if (!response.ok) throw new ApiError("internal", "Chưa đăng xuất được.");
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- cần tải lại cả trang
  location.assign("/");
}

/** Chỉ gọi từ trình duyệt, vì cookie của lượt làm gắn với đường dẫn này. */
export async function api<T>(
  path: string,
  { method = "GET", body, keepalive }: { method?: string; body?: unknown; keepalive?: boolean } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      keepalive,
      cache: "no-store",
      headers: body === undefined || body instanceof Blob ? undefined : { "Content-Type": "application/json" },
      body: body === undefined || body instanceof Blob ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("offline", "Không có kết nối mạng. Kiểm tra mạng rồi thử lại.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null)
    throw new ApiError(
      data?.error ?? "internal",
      data?.message ?? "Queztzone đang gặp lỗi. Thử lại sau ít phút.",
    );
  return data;
}

export const examPath = (code: string) => `/exams/${encodeURIComponent(code)}`;
