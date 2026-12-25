// Kiểu dữ liệu theo docs/api.md.
export type Mode = "exam" | "practice" | "arena";

export type ExamSummary = {
  code: string;
  title: string;
  mode: Mode;
  owner: string;
  questionCount: number;
  timeLimitMinutes: number | null;
  opensAt: string | null;
  closesAt: string | null;
  needsSignIn: boolean;
  needsSafekey: boolean;
  needsJoinkey: boolean;
};

export type Me = {
  name: string;
  username: string | null; // null: đăng nhập bằng Google, không có mật khẩu
  email: string | null; // luôn là địa chỉ đã xác nhận
  pendingEmail: string | null; // đã khai, chưa xác nhận
  role: "learner" | "lecturer";
  emailNotifications: boolean;
  onboarded: boolean; // false: chưa khai thông tin sau khi đăng ký
  lecturerRequest: "pending" | "rejected" | null; // null: chưa xin, hoặc đã được duyệt
  admin: boolean;
};

export type Exam = ExamSummary & {
  state: "not_open" | "open" | "closed";
  description: string;
  rules: string;
  infoFields: ("owner" | "opens_at" | "closes_at" | "max_attempts" | "time_limit" | "rules")[];
  maxAttempts: number | null;
  display: "full" | "paged" | "grouped" | "paper";
  questionsPerPage: number | null;
  questionSeconds: number | null; // chỉ có ở đấu trường
  totalPoints: number | null;
  penalizeWrong: boolean;
  penaltyRate: number | null;
  hasMultipleAnswers: boolean;
  questionTypes: QuestionType[];
  trueFalseScale: "even" | "thpt_2025";
  showScore: "after_submit" | "after_close";
  showAnswers: "after_submit" | "after_close" | "never";
  attemptsUsed: number | null; // null với khách
  live: boolean; // đấu trường cả lớp thi cùng lúc
  roomOpen: boolean; // giáo viên đang mở phòng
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

/** Mỗi dạng câu chỉ dùng trường của mình. */
export type Answer = {
  selected?: string[];
  statements?: Record<string, boolean>;
  text?: string;
  blanks?: Record<string, string>;
  pairs?: Record<string, string>;
  order?: string[];
  essay?: string;
};
export type Group = { id: string; prompt: string };
export type Option = { id: string; text: string };

type MultipleChoice = { type: "multiple_choice"; content: { options: Option[]; multiple?: boolean } };
type TrueFalse = { type: "true_false"; content: { statements: Option[] } };
type Numeric = { type: "numeric"; content: { exact?: boolean; decimals?: number } };
type FillBlank = { type: "fill_blank"; content: { blanks: string[]; caseSensitive?: boolean } };
type Matching = { type: "matching"; content: { left: Option[]; right: Option[] } };
type Ordering = { type: "ordering"; content: { items: Option[] } };
type Essay = { type: "essay"; content: object };
type Placed = {
  position: number;
  groupId: string | null;
  prompt: string;
  points: number;
  penalty: number;
  answer: Answer | null;
  marked: boolean;
  secondsLeft?: number; // chỉ có ở câu đang mở của đấu trường
};
export type Question = Placed & (MultipleChoice | TrueFalse | Numeric | FillBlank | Matching | Ordering | Essay);
export type QuestionType = Question["type"];

export type Attempt = {
  learnerName: string;
  resumeCode: string | null; // null với người đã đăng nhập
  secondsElapsed: number;
  secondsLeft: number | null;
  revision: number;
  previousClientId: string | null;
  highlights: unknown[];
  groups: Group[];
  questions: (Question | ResultQuestion)[]; // câu đã chốt có kèm đáp án; đấu trường chỉ gồm các câu đã mở
};

export type Opened =
  | { status: "submitted"; attempt: null }
  | { status: "opened" | "warned"; attempt: Attempt };

export type Outcome = "right" | "partial" | "wrong" | "blank" | "ungraded";
export type ResultQuestion = Placed & {
  number: number;
  score: number | null; // null: câu tự luận chờ giáo viên chấm
  comment: string; // nhận xét của giáo viên cho câu tự luận
  outcome: Outcome;
  explanation: string;
} & (
    | (MultipleChoice & { key: { correct: string[] } })
    | (TrueFalse & { key: { statements: Record<string, boolean> } })
    | (Numeric & { key: { value: string } })
    | (FillBlank & { key: { blanks: Record<string, string[]> } })
    | (Matching & { key: { pairs: Record<string, string> } })
    | (Ordering & { key: { order: string[] } })
    | (Essay & { key: object })
  );

/** Câu đã chốt ở luyện tập và đấu trường. */
export const isLocked = (question: Question | ResultQuestion): question is ResultQuestion => "outcome" in question;

export type PastAttempt = {
  id: string;
  title: string;
  mode: Mode;
  retry: boolean; // luyện lại các câu sai của một lượt trước
  submittedAt: string;
  durationSeconds: number;
  score: number | null; // null: chưa công bố hoặc chờ chấm
  maxScore: number;
  ungraded: number; // số câu tự luận chờ giáo viên chấm
  closesAt: string | null;
};

export type Result = {
  code: string;
  title: string;
  mode: Mode;
  retry: boolean;
  guest: boolean;
  learnerName: string;
  startedAt: string;
  submittedAt: string;
  durationSeconds: number;
  submittedBecause: "time" | "devices" | null;
  questionCount: number;
  unanswered: number;
  ungraded: number; // số câu tự luận chờ giáo viên chấm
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
