import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AttemptSession } from "./attempt-session";

const CODE = "EX-MAUTHU234567";
const question = (position: number) => ({ position, answer: null, marked: false });
const pick = (id: string) => ({ answer: { selected: [id] } });

let store: Map<string, string>;
let requests: { method: string; path: string; body: Record<string, unknown> }[];
let previousClientId: string | null;
let secondsLeft: number | null;
let inUseElsewhere: boolean;
let mode: string;
/** Các câu server trả về khi mở bài. */
let questions: object[];
/** Đổi câu trả lời của server cho PUT và submit. */
let reply: (path: string) => unknown;

class Failure {
  constructor(readonly error: string) {}
}
const fail = (error: string) => new Failure(error);
const saves = () => requests.filter((r) => r.method === "PUT").map((r) => r.body);

beforeEach(() => {
  vi.useFakeTimers();
  store = new Map();
  requests = [];
  previousClientId = null;
  secondsLeft = 600;
  inUseElsewhere = false;
  mode = "exam";
  questions = [question(1), question(2)];
  reply = (path) => (path.endsWith("/submit") ? { changesSaved: true } : { revision: 0, secondsLeft });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
  const events = { addEventListener() {}, removeEventListener() {}, visibilityState: "visible" };
  vi.stubGlobal("document", events);
  vi.stubGlobal("addEventListener", () => {});
  vi.stubGlobal("removeEventListener", () => {});
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    const body = init.body ? JSON.parse(String(init.body)) : {};
    requests.push({ method: init.method!, path, body });
    let data: unknown;
    if (init.method === "GET") data = { mode, attempt: { submitted: false, inUseElsewhere } };
    else if (path.endsWith("/open")) {
      data = {
        status: "opened",
        attempt: {
          secondsElapsed: 0,
          secondsLeft,
          revision: 5,
          previousClientId,
          highlights: [],
          groups: [],
          questions,
        },
      };
      previousClientId = body.clientId;
    } else data = await reply(path);
    return {
      ok: !(data instanceof Failure),
      json: async () => (data instanceof Failure ? { error: data.error, message: "" } : data),
    };
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function begin() {
  const session = new AttemptSession(CODE);
  const stop = session.start();
  await vi.advanceTimersByTimeAsync(0);
  expect(session.getSnapshot().phase).toBe("open");
  return { session, stop };
}

it("groups changes and saves at most every 10 seconds", async () => {
  const { session, stop } = await begin();
  session.setEntry(1, pick("a"));
  session.setEntry(1, pick("b"));
  session.setEntry(2, { marked: true });
  expect(session.getSnapshot().save).toBe("local");
  await vi.advanceTimersByTimeAsync(3000);
  expect(saves()).toHaveLength(1);
  expect(saves()[0]).toMatchObject({
    revision: 6,
    changes: [
      { position: 1, answer: { selected: ["b"] }, marked: false },
      { position: 2, answer: null, marked: true },
    ],
  });
  expect(session.getSnapshot().save).toBe("saved");
  session.setEntry(1, pick("c"));
  await vi.advanceTimersByTimeAsync(6000);
  expect(saves()).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(4000);
  expect(saves()[1]).toMatchObject({ revision: 7, changes: [{ position: 1 }] });
  stop();
});

it("keeps a change made while a save is on its way", async () => {
  const { session, stop } = await begin();
  const { promise, resolve } = Promise.withResolvers();
  reply = () => promise;
  session.setEntry(1, pick("a"));
  await vi.advanceTimersByTimeAsync(3000);
  session.setEntry(1, pick("b"));
  resolve({ revision: 6, secondsLeft });
  await vi.advanceTimersByTimeAsync(0);
  expect(session.getSnapshot().save).toBe("local");
  await vi.advanceTimersByTimeAsync(11_000);
  expect(saves()[1]).toMatchObject({ changes: [{ position: 1, answer: { selected: ["b"] } }] });
  stop();
});

it("retries with a higher revision after a failure and keeps the draft", async () => {
  const { session, stop } = await begin();
  const ok = reply;
  reply = () => fail("internal");
  session.setEntry(1, pick("a"));
  await vi.advanceTimersByTimeAsync(2000);
  expect(session.getSnapshot().save).toBe("failed");
  expect(store.get(`draft:${CODE}`)).toContain('"a"');
  reply = ok;
  await vi.advanceTimersByTimeAsync(4000);
  expect(saves().at(-1)).toMatchObject({ revision: 7, changes: [{ position: 1 }] });
  expect(session.getSnapshot().save).toBe("saved");
  stop();
});

it("restores an unsent change unless another place has written since", async () => {
  const first = await begin();
  first.session.setEntry(1, pick("a"));
  const draft = store.get(`draft:${CODE}`)!;
  first.stop();

  const second = await begin();
  expect(second.session.getSnapshot().entries[1].answer).toEqual({ selected: ["a"] });
  second.stop();

  store.set(`draft:${CODE}`, draft);
  previousClientId = "another-device";
  const third = await begin();
  expect(third.session.getSnapshot().entries[1].answer).toBeNull();
  third.stop();
});

it("submits the last changes and clears the browser when time is up", async () => {
  secondsLeft = 5;
  const { session, stop } = await begin();
  await vi.advanceTimersByTimeAsync(4500);
  session.setEntry(2, pick("a"));
  await vi.advanceTimersByTimeAsync(1000);
  expect(["expired", "submitted"]).toContain(session.getSnapshot().phase);
  expect(store.has(`draft:${CODE}`)).toBe(false);
  await vi.advanceTimersByTimeAsync(5000);
  expect(session.getSnapshot().phase).toBe("submitted");
  const sent = [...requests].reverse().find((r) => r.path.endsWith("/submit"))!.body;
  expect(sent.changes).toMatchObject([{ position: 2, answer: { selected: ["a"] } }]);
  stop();
});

it("does not reopen on a locked device until the learner asks", async () => {
  const { session, stop } = await begin();
  reply = () => fail("other_device");
  session.setEntry(1, pick("a"));
  await vi.advanceTimersByTimeAsync(3000);
  expect(session.getSnapshot().phase).toBe("locked");
  stop();

  inUseElsewhere = true;
  const opens = () => requests.filter((r) => r.path.endsWith("/open")).length;
  const again = new AttemptSession(CODE);
  const stopAgain = again.start();
  await vi.advanceTimersByTimeAsync(0);
  expect(again.getSnapshot().phase).toBe("locked");
  expect(opens()).toBe(1);
  await again.open(true);
  expect(opens()).toBe(2);
  expect(again.getSnapshot().phase).toBe("open");
  stopAgain();
});

it("releases the attempt when the page closes", async () => {
  const { session, stop } = await begin();
  session.setEntry(1, pick("a"));
  stop();
  await vi.advanceTimersByTimeAsync(0);
  expect(saves().at(-1)).toMatchObject({ closing: true, changes: [{ position: 1 }] });
});

const locks = () => requests.filter((r) => r.path.endsWith("/lock")).map((r) => r.body);

it("locks a practice answer once and stops saving after the last question", async () => {
  mode = "practice";
  const { session, stop } = await begin();
  let submitted = false;
  const ok = reply;
  reply = (path) =>
    path.endsWith("/lock")
      ? { question: { ...question(1), ...pick("a"), outcome: "wrong" }, submitted }
      : ok(path);
  session.setEntry(1, pick("a"));
  void session.lockAnswer(1);
  await session.lockAnswer(1); // bấm hai lần
  await vi.advanceTimersByTimeAsync(0);
  expect(locks()).toMatchObject([{ position: 1, ...pick("a") }]);
  expect(session.getSnapshot().attempt!.questions[0]).toMatchObject({ outcome: "wrong" });

  submitted = true;
  session.setEntry(2, pick("b"));
  expect(session.getSnapshot().save).toBe("local");
  await session.lockAnswer(2);
  expect(session.getSnapshot()).toMatchObject({ phase: "open", finished: true, save: "saved" });
  const sent = requests.length;
  await vi.advanceTimersByTimeAsync(3600_000);
  stop();
  expect(requests).toHaveLength(sent); // học sinh vẫn đọc được lời giải, không bị chuyển trang
});

it("opens arena questions one by one and locks the choice when the time of a question is up", async () => {
  mode = "arena";
  questions = [];
  let position = 1;
  const ok = reply;
  reply = (path) =>
    path.endsWith("/next")
      ? { groups: [], question: { ...question(position), secondsLeft: 20 } }
      : path.endsWith("/lock")
        ? { question: { ...question(position), ...pick("a"), outcome: "right" }, submitted: false }
        : ok(path);
  const { session, stop } = await begin();
  await vi.advanceTimersByTimeAsync(0);
  session.setEntry(1, pick("a"));
  await vi.advanceTimersByTimeAsync(19_000);
  expect(locks()).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(1000);
  expect(locks()).toMatchObject([{ position: 1, ...pick("a") }]);

  position = 2;
  await session.next();
  expect(session.getSnapshot().attempt!.questions.map((q) => q.position)).toEqual([1, 2]);
  stop();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(locks()).toHaveLength(1);
});
