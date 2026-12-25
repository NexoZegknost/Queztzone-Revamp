import {
  api,
  type Answer,
  type Attempt,
  type Exam,
  type Group,
  type Opened,
  type Question,
  type ResultQuestion,
  errorCode,
  errorText,
  examPath,
} from "./api";
import type { Highlight } from "./highlight";
import { deviceId, forgetAttempt, newId, readStore, rememberUnfinished, writeStore } from "./storage";

const SAVE_EVERY = 10_000;
const HEARTBEAT = 30_000;
const MAX_HIGHLIGHTS = 500; // server nhận tối đa 32 KB

export type Entry = { answer: Answer | null; marked: boolean };
type Entries = Record<number, Entry>;
type Draft = { clientId: string; changes: Entries; highlights: Highlight[] | null };

export type Snapshot = {
  phase: "loading" | "open" | "expired" | "submitted" | "locked" | "missing" | "error";
  exam: Exam | null;
  attempt: Attempt | null;
  entries: Entries;
  highlights: Highlight[];
  save: "saved" | "local" | "offline" | "failed";
  warned: boolean;
  submitting: boolean;
  locking: boolean;
  lockError: string;
  finished: boolean; // câu cuối đã chốt nên bài đã nộp, học sinh còn đang đọc lời giải
  questionEndsAt: number; // đấu trường: lúc hết giờ của câu đang mở
  startedAt: number;
  endsAt: number | null;
  error: string;
};

const EMPTY: Snapshot = {
  phase: "loading",
  exam: null,
  attempt: null,
  entries: {},
  highlights: [],
  save: "saved",
  warned: false,
  submitting: false,
  locking: false,
  lockError: "",
  finished: false,
  questionEndsAt: 0,
  startedAt: 0,
  endsAt: null,
  error: "",
};

// Mở và đóng bài phải tới server đúng thứ tự, kể cả khi trang được mở lại ngay sau khi đóng.
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(run: () => Promise<T>) {
  const next = turn.then(run, run);
  turn = next.catch(() => {});
  return next;
}

/** Một lần mở trang làm bài: giữ câu trả lời, tự lưu, tính giờ và nộp. */
export class AttemptSession {
  private snapshot = EMPTY;
  private listeners = new Set<() => void>();
  private clientId = "";
  private revision = 0;
  private pending: Entries = {};
  private highlightsChanged = false;
  private inFlight: Promise<void> | null = null;
  private sendAt = 0;
  private lastSent = 0;
  private failures = 0;
  private expireAt = Infinity;
  private timer: ReturnType<typeof setInterval> | undefined;
  private questionTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(readonly code: string) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;
  getServerSnapshot = () => EMPTY;

  private set(change: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...change };
    this.listeners.forEach((listener) => listener());
  }

  start() {
    this.timer = setInterval(this.tick, 1000);
    addEventListener("online", this.sendNow);
    addEventListener("pagehide", this.close);
    addEventListener("pageshow", this.restore);
    document.addEventListener("visibilitychange", this.onVisibility);
    void this.open(false);
    return () => {
      clearInterval(this.timer);
      removeEventListener("online", this.sendNow);
      removeEventListener("pagehide", this.close);
      removeEventListener("pageshow", this.restore);
      document.removeEventListener("visibilitychange", this.onVisibility);
      this.close();
      this.clientId = "";
    };
  }

  /** `force`: học sinh đã bấm "Làm tiếp ở đây". Máy từng bị khóa không tự mở, vì mở là tính vi phạm. */
  open = (force: boolean) => {
    const clientId = newId();
    this.clientId = clientId;
    this.set({ phase: "loading", error: "" });
    return inTurn(async () => {
      // Trang đã đóng hoặc được mở lại trong lúc chờ tới lượt.
      if (this.clientId !== clientId) return;
      try {
        const exam = await api<Exam>(`${examPath(this.code)}?deviceId=${deviceId()}`);
        if (this.clientId !== clientId) return;
        this.set({ exam });
        if (!exam.attempt) return this.leave("missing");
        if (exam.attempt.submitted) return this.leave("submitted");
        if (!force && exam.attempt.inUseElsewhere && readStore(`locked:${this.code}`))
          return this.set({ phase: "locked" });
        const opened = await api<Opened>(`${examPath(this.code)}/attempt/open`, {
          method: "POST",
          body: { clientId, deviceId: deviceId() },
        });
        if (this.clientId !== clientId) {
          // Đã rời trang khi server vừa trao quyền ghi: trả lại ngay.
          if (opened.attempt)
            await this.request({ clientId, revision: opened.attempt.revision + 1, changes: [], closing: true });
          return;
        }
        if (opened.status === "submitted") return this.leave("submitted");
        this.opened(opened.attempt, opened.status === "warned");
      } catch (error) {
        if (this.clientId !== clientId) return;
        if (errorCode(error) === "submitted") return this.leave("submitted");
        if (["no_attempt", "not_found"].includes(errorCode(error))) return this.leave("missing");
        this.set({ phase: "error", error: errorText(error) });
      }
    });
  };

  private opened(attempt: Attempt, warned: boolean) {
    const draft = readStore<Draft>(`draft:${this.code}`);
    // Nơi khác đã ghi sau bản trên máy này thì bản trên server mới hơn.
    const usable = draft && draft.clientId === attempt.previousClientId ? draft : null;
    this.pending = usable?.changes ?? {};
    this.highlightsChanged = !!usable?.highlights;
    this.revision = attempt.revision;
    this.failures = 0;
    this.lastSent = 0;
    const entries = Object.fromEntries(
      attempt.questions.map(({ position, answer, marked }) => [position, { answer, marked }]),
    );
    this.set({
      phase: "open",
      attempt,
      warned,
      entries: { ...entries, ...this.pending },
      highlights: usable?.highlights ?? (attempt.highlights as Highlight[]),
      save: this.isDirty() ? "local" : "saved",
      submitting: false,
      locking: false,
      lockError: "",
      finished: false,
      startedAt: Date.now() - attempt.secondsElapsed * 1000,
    });
    this.syncClock(attempt.secondsLeft);
    writeStore(`locked:${this.code}`, null);
    rememberUnfinished(this.code);
    this.keepDraft();
    this.sendAt = Date.now() + (this.isDirty() ? 0 : HEARTBEAT);
    if (this.snapshot.exam?.mode !== "arena") return;
    const last = attempt.questions.at(-1);
    if (!last) void this.next();
    else this.startQuestionClock(last);
  }

  /** Hết giờ của câu thì chốt câu trả lời đang chọn. */
  private startQuestionClock({ position, secondsLeft }: Question) {
    clearTimeout(this.questionTimer);
    if (secondsLeft === undefined) return;
    this.set({ questionEndsAt: Date.now() + secondsLeft * 1000 });
    this.questionTimer = setTimeout(() => this.lockAnswer(position), secondsLeft * 1000);
  }

  /** Một yêu cầu chốt câu hoặc mở câu. Mỗi lúc chỉ có một, để bấm hai lần không bỏ qua câu nào. */
  private async step<T>(path: string, body: object, done: (response: T) => void) {
    if (this.snapshot.phase !== "open" || this.snapshot.locking || this.snapshot.finished) return;
    const { clientId } = this;
    this.set({ locking: true, lockError: "" });
    try {
      const response = await api<T>(`${examPath(this.code)}/attempt/${path}`, {
        method: "POST",
        body: { clientId, ...body },
      });
      if (this.clientId !== clientId || this.snapshot.phase !== "open") return;
      this.set({ locking: false });
      done(response);
    } catch (error) {
      if (this.clientId !== clientId) return;
      this.set({ locking: false });
      const code = errorCode(error);
      if (code === "submitted") this.leave("submitted");
      else if (code === "other_device") this.lock();
      else if (code === "no_attempt" || code === "not_found") this.leave("missing");
      else this.set({ lockError: errorText(error) });
    }
  }

  /** Luyện tập và đấu trường: từ đây câu trả lời không đổi được nữa, và server gửi đáp án. */
  lockAnswer = (position: number, answer = this.snapshot.entries[position].answer) =>
    this.step<{ question: ResultQuestion; submitted: boolean }>(
      "lock",
      { position, answer },
      ({ question, submitted }) => {
        clearTimeout(this.questionTimer);
        const attempt = this.snapshot.attempt!;
        const entry = { ...this.snapshot.entries[position], answer: question.answer };
        this.set({
          attempt: { ...attempt, questions: attempt.questions.map((q) => (q.position === position ? question : q)) },
          entries: { ...this.snapshot.entries, [position]: entry },
          finished: submitted,
          ...(submitted && { save: "saved" as const }), // bài đã nộp, không còn gì để gửi
        });
        if (submitted) forgetAttempt(this.code);
      },
    );

  /** Đấu trường: mở câu kế tiếp, đồng hồ của câu chạy từ lúc này. */
  next = () =>
    this.step<{ groups: Group[]; question: Question }>("next", {}, ({ groups, question }) => {
      const attempt = this.snapshot.attempt!;
      const { position, answer, marked } = question;
      this.set({
        attempt: {
          ...attempt,
          groups: [...attempt.groups, ...groups],
          questions: [...attempt.questions.filter((q) => q.position !== position), question],
        },
        entries: { ...this.snapshot.entries, [position]: { answer, marked } },
      });
      this.startQuestionClock(question);
    });

  /** Bài không còn làm được ở trang này. */
  private leave(phase: "submitted" | "missing") {
    clearTimeout(this.questionTimer);
    forgetAttempt(this.code);
    this.pending = {};
    this.highlightsChanged = false;
    this.set({ phase, submitting: false });
  }

  private lock() {
    clearTimeout(this.questionTimer);
    writeStore(`locked:${this.code}`, true);
    this.set({ phase: "locked", submitting: false });
  }

  private isDirty = () => this.highlightsChanged || Object.keys(this.pending).length > 0;

  private keepDraft() {
    writeStore(`draft:${this.code}`, {
      clientId: this.clientId,
      changes: this.pending,
      highlights: this.highlightsChanged ? this.snapshot.highlights : null,
    } satisfies Draft);
  }

  private changed() {
    const draft = readStore<Draft>(`draft:${this.code}`);
    if (draft && draft.clientId !== this.clientId) return this.lock(); // cửa sổ khác đã mở bài này
    this.keepDraft();
    if (this.snapshot.save === "saved") this.set({ save: "local" });
    if (!this.failures)
      this.sendAt = Math.min(this.sendAt, Math.max(Date.now() + 1500, this.lastSent + SAVE_EVERY));
  }

  setEntry(position: number, change: Partial<Entry>) {
    if (this.snapshot.phase !== "open" || this.snapshot.finished) return;
    const entry = { ...this.snapshot.entries[position], ...change };
    this.pending = { ...this.pending, [position]: entry };
    this.set({ entries: { ...this.snapshot.entries, [position]: entry } });
    this.changed();
  }

  setHighlights(highlights: Highlight[]) {
    if (this.snapshot.phase !== "open" || this.snapshot.finished || highlights.length > MAX_HIGHLIGHTS) return;
    this.highlightsChanged = true;
    this.set({ highlights });
    this.changed();
  }

  dismissWarning = () => this.set({ warned: false });

  private syncClock(secondsLeft: number | null) {
    const endsAt = secondsLeft === null ? null : Date.now() + secondsLeft * 1000;
    // Rải việc tự nộp trong 3 giây để cả lớp không gửi cùng một lúc.
    this.expireAt = endsAt === null ? Infinity : endsAt + Math.random() * 3000;
    this.set({ endsAt });
  }

  private tick = () => {
    if (this.snapshot.finished) return;
    const { phase, endsAt } = this.snapshot;
    const now = Date.now();
    if (phase === "open" && endsAt !== null && now >= endsAt) {
      this.set({ phase: "expired", submitting: false });
      forgetAttempt(this.code);
      this.sendAt = this.expireAt;
    }
    if (now < this.sendAt || this.inFlight) return;
    if (this.snapshot.phase === "expired") void this.submit();
    else if (phase === "open" && !this.snapshot.submitting) void this.send();
  };

  private sendNow = () => {
    this.sendAt = 0;
    this.tick();
  };

  private onVisibility = () => {
    if (document.visibilityState === "visible" || this.isDirty()) this.sendNow();
  };

  /** Trang được trình duyệt giữ lại rồi mở lại bằng nút quay lại. */
  private restore = (event: PageTransitionEvent) => {
    if (event.persisted) void this.open(false);
  };

  private body(closing = false) {
    return {
      clientId: this.clientId,
      revision: ++this.revision,
      changes: Object.entries(this.pending).map(([position, entry]) => ({
        position: Number(position),
        ...entry,
      })),
      ...(this.highlightsChanged && { highlights: this.snapshot.highlights }),
      ...(closing && { closing }),
    };
  }

  private request(body: object) {
    return api<{ revision: number; secondsLeft: number | null }>(`${examPath(this.code)}/attempt`, {
      method: "PUT",
      body,
      keepalive: "closing" in body,
    });
  }

  private send() {
    const { pending, highlightsChanged, clientId } = this;
    const { highlights } = this.snapshot;
    this.lastSent = Date.now();
    this.inFlight = this.request(this.body())
      .then(({ secondsLeft }) => {
        if (this.clientId !== clientId) return;
        // Chỉ bỏ những thay đổi server đã nhận, giữ những thay đổi mới hơn.
        this.pending = Object.fromEntries(
          Object.entries(this.pending).filter(([key, entry]) => entry !== pending[Number(key)]),
        );
        if (highlightsChanged && highlights === this.snapshot.highlights) this.highlightsChanged = false;
        this.failures = 0;
        this.sendAt = Date.now() + (this.isDirty() ? SAVE_EVERY : HEARTBEAT);
        if (this.snapshot.phase !== "open" || this.snapshot.finished) return;
        this.keepDraft();
        this.syncClock(secondsLeft);
        this.set({ save: this.isDirty() ? "local" : "saved" });
      })
      .catch((error) => {
        if (this.clientId === clientId) this.failed(error);
      })
      .finally(() => {
        this.inFlight = null;
      });
    return this.inFlight;
  }

  private failed(error: unknown) {
    if (this.snapshot.finished) return; // lần lưu gửi trước khi chốt câu cuối
    const code = errorCode(error);
    if (code === "submitted") return this.leave("submitted");
    if (code === "other_device") return this.lock();
    if (code === "no_attempt" || code === "not_found") return this.leave("missing");
    this.failures++;
    this.sendAt = Date.now() + Math.min(60, 2 ** this.failures) * 1000 * (0.8 + Math.random() * 0.2);
    this.set({ save: code === "offline" ? "offline" : "failed", submitting: false });
  }

  submit = async () => {
    if (this.snapshot.submitting) return;
    this.set({ submitting: true });
    await this.inFlight;
    if (!["open", "expired"].includes(this.snapshot.phase)) return;
    const { clientId } = this;
    const answered = Object.keys(this.pending).length;
    this.inFlight = api<{ changesSaved: boolean }>(`${examPath(this.code)}/attempt/submit`, {
      method: "POST",
      body: this.body(),
    })
      .then(({ changesSaved }) => {
        if (!changesSaved && answered) writeStore(`late:${this.code}`, answered);
        this.leave("submitted");
      })
      .catch((error) => {
        if (this.clientId === clientId) this.failed(error);
      })
      .finally(() => {
        this.inFlight = null;
      });
    await this.inFlight;
  };

  /** Rời trang: gửi nốt phần chưa lưu và trả quyền ghi để máy khác mở được ngay. */
  private close = () => {
    clearTimeout(this.questionTimer);
    if (this.snapshot.phase !== "open" || this.snapshot.finished || this.snapshot.submitting) return;
    const body = this.body(true);
    const sent = this.request(body).catch(() => {});
    void inTurn(() => sent);
    this.set({ phase: "loading" });
  };
}
